
import { Expo } from 'expo-server-sdk';
import Notification from '../models/Notification.js';
import DeviceToken from '../models/DeviceToken.js';
import User from '../models/User.js';
import ProjectAssignment from '../models/ProjectAssignment.js';
import { ROLES } from '../config/constants.js';

const expo = new Expo();

async function sendPushNotifications(userIds, payload) {
  try {
    if (!userIds.length) {
      console.log('No users available for push notifications.');
      return;
    }

    const devices = await DeviceToken.find({
      user: { $in: userIds },
    });

    console.log('========== PUSH DEBUG ==========');
    console.log('Target users:', userIds.map(String));
    console.log('Devices found:', devices.length);

    const validDevices = devices.filter((device) =>
      Expo.isExpoPushToken(device.token)
    );

    console.log('Valid Expo tokens:', validDevices.length);
    console.log('================================');

    if (!validDevices.length) {
      console.log('No valid Expo device tokens found.');
      return;
    }

    const messages = validDevices.map((device) => ({
      to: device.token,
      sound: 'default',
      title: payload.title,
      body: payload.message,
      data: {
        type: payload.type,
        project: payload.project?.toString(),
        entity: payload.entity,
      },
    }));

    const chunks = expo.chunkPushNotifications(messages);

    for (const chunk of chunks) {
      try {
        const tickets = await expo.sendPushNotificationsAsync(chunk);

        tickets.forEach((ticket) => {
          if (ticket.status === 'error') {
            console.error(
              'Expo push error:',
              ticket.message,
              ticket.details
            );
          } else {
            console.log('Expo push accepted:', ticket.id);
          }
        });
      } catch (error) {
        console.error(
          'Push notification sending failed:',
          error.message
        );
      }
    }
  } catch (error) {
    console.error(
      'Push notification service failed:',
      error.message
    );
  }
}

/*
  In-app notifications.
  payload: { type, title, message, project, entity, dedupeKey }
  exclude: a user ID who should not be notified.
*/

export async function notifyUsers(userIds, payload, { exclude } = {}) {
  try {
    const ids = [...new Set(userIds.map(String))].filter(
      (id) => id !== String(exclude)
    );

    const results = await Promise.allSettled(
      ids.map((user) =>
        Notification.create({ ...payload, user })
      )
    );

    results.forEach((result) => {
      if (result.status === 'rejected') {
        console.error(
          'Notification save error:',
          result.reason?.message,
          result.reason?.errors
            ? Object.keys(result.reason.errors)
            : ''
        );
      }
    });

    const successfulUserIds = results
      .filter((result) => result.status === 'fulfilled')
      .map((result, index) => {
        // Preserve the user ID associated with each successful save.
        return ids[results.findIndex((item) => item === result)];
      });

    console.log('Notification users:', ids.length);
    console.log(
      'Saved notifications:',
      successfulUserIds.length
    );

    // Push delivery is independent of in-app notification saving.
    await sendPushNotifications(ids, payload);
  } catch (err) {
    console.error('Notification failed:', err.message);
  }
}

export async function notifyAdmins(payload, options) {
  const ids = await User.find({
    role: ROLES.SUPER_ADMIN,
    isActive: true,
  }).distinct('_id');

  return notifyUsers(ids, payload, options);
}

export async function notifyProjectEngineers(projectId, payload, options) {
  const ids = await ProjectAssignment.find({
    project: projectId,
    role: ROLES.ENGINEER,
    isActive: true,
  }).distinct('user');

  return notifyUsers(ids, payload, options);
}
