import { Expo } from 'expo-server-sdk';
import Notification from '../models/Notification.js';
import DeviceToken from '../models/DeviceToken.js';
import User from '../models/User.js';
import ProjectAssignment from '../models/ProjectAssignment.js';
import { ROLES } from '../config/constants.js';

const expo = new Expo();

async function sendPushNotifications(userIds, payload) {
  try {
    const devices = await DeviceToken.find({
      user: { $in: userIds },
    });
    console.log('========== PUSH DEBUG ==========');
console.log('Target users:', userIds.map(String));
console.log('Devices found:', devices.length);
console.log(
  'Valid Expo tokens:',
  devices.filter((d) => Expo.isExpoPushToken(d.token)).length
);
console.log('================================');

    const messages = devices
      .filter((device) => Expo.isExpoPushToken(device.token))
      .map((device) => ({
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
    console.error('Push notification sending failed:', error.message);
  }
}
  } catch (error) {
    console.error('Push notification service failed:', error.message);
  }
}


/*
  In-app notifications. A failure here is logged and never breaks the request.
  payload: { type, title, message, project, entity: { kind, id }, dedupeKey }
  exclude: a user ID who should not be notified (usually the person who acted).
*/

export async function notifyUsers(userIds, payload, { exclude } = {}) {
  try {
    const ids = [...new Set(userIds.map(String))].filter(
      (id) => id !== String(exclude)
    );

    const results = await Promise.allSettled(
      ids.map(async (user) => {
        await Notification.create({ ...payload, user });
        return user;
      })
    );

    const successfulUserIds = results
      .filter((result) => result.status === 'fulfilled')
      .map((result) => result.value);

    await sendPushNotifications(successfulUserIds, payload);
    console.log('Notification users:', ids.length);
console.log('Successfully saved notifications:', successfulUserIds.length);
  } catch (err) {
    console.error('⚠️ Notification failed:', err.message);
  }
}


export async function notifyAdmins(payload, options) {
  const ids = await User.find({ role: ROLES.SUPER_ADMIN, isActive: true }).distinct('_id');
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