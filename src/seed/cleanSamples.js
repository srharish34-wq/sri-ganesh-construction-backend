import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { connectDB, disconnectDB } from '../config/db.js';

/*
  Deletes ONLY the sample data made by seed.js. Keeps your Super Admin, your own projects,
  and any sample account that is used by one of your own projects.
    node src/seed/cleanSamples.js          shows what would be deleted
    node src/seed/cleanSamples.js --yes    deletes it
*/
const confirmed = process.argv.includes('--yes');
const SAMPLE_DESC = 'Sample project created by the development seed script.';

if (env.NODE_ENV === 'production') { console.error('❌ Disabled in production.'); process.exit(1); }
await connectDB();
const dbName = mongoose.connection.name;
if (!/(dev|test|local)/i.test(dbName)) { console.error(`❌ "${dbName}" is not a dev database.`); await disconnectDB(); process.exit(1); }
const db = mongoose.connection.db;
const S = (v) => String(v);

// 1. Sample projects and your own projects
const sampleProjects = await db.collection('projects').find({ description: SAMPLE_DESC }).toArray();
const keptProjects = await db.collection('projects').find({ description: { $ne: SAMPLE_DESC } }).toArray();
const sampleProjectIds = sampleProjects.map((p) => p._id);
const keptProjectIds = keptProjects.map((p) => p._id);

// 2. Sample users, except those used by your own projects
const sampleUsers = await db.collection('users').find({
  role: { $ne: 'super_admin' },
  $or: [{ email: /@example\.test$/ }, { role: 'worker', phone: /^9840000(00[1-9]|01[0-2])$/ }],
}).toArray();

const keepIds = new Set();
keptProjects.forEach((p) => p.customer && keepIds.add(S(p.customer)));
(await db.collection('projectassignments').find({ project: { $in: keptProjectIds } }).toArray())
  .forEach((a) => keepIds.add(S(a.user)));

const usersToDelete = sampleUsers.filter((u) => !keepIds.has(S(u._id)));
const usersKept = sampleUsers.filter((u) => keepIds.has(S(u._id)));
const deleteUserIds = usersToDelete.map((u) => u._id);

console.log(`Database: ${dbName}\n`);
console.log(`Projects KEPT (${keptProjects.length}):`);
keptProjects.forEach((p) => console.log(`   ${p.projectCode}  ${p.name}`));
console.log(`\nSample accounts KEPT because your projects use them (${usersKept.length}):`);
usersKept.forEach((u) => console.log(`   ${u.role}  ${u.name}  ${u.email || u.phone}`));
console.log(`\nWill delete: ${sampleProjects.length} projects, ${usersToDelete.length} users\n`);

// 3. Everything that belongs to the sample projects or sample users
const plan = [{ c: 'projects', q: { _id: { $in: sampleProjectIds } } }, { c: 'users', q: { _id: { $in: deleteUserIds } } }];
const skip = new Set(['projects', 'users', 'auditlogs', 'counters']);
for (const { name } of (await db.listCollections().toArray())) {
  if (name.startsWith('system.') || skip.has(name)) continue;
  plan.push({ c: name, q: { $or: [{ project: { $in: sampleProjectIds } }, { user: { $in: deleteUserIds } }] } });
}
for (const step of plan) {
  step.count = await db.collection(step.c).countDocuments(step.q);
  if (step.count) console.log(`  ${step.c.padEnd(24)} ${step.count}`);
}

if (!confirmed) { console.log('\nNothing deleted. Check the lists above, then add --yes.'); await disconnectDB(); process.exit(0); }

for (const step of plan) if (step.count) await db.collection(step.c).deleteMany(step.q);
console.log('\n✅ Sample data deleted. Audit history was kept.');
await disconnectDB();