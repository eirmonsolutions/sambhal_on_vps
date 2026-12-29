/**
 * Give a number admin access, creating the staff account if it is new. This is how
 * the first admin gets in; after that, admins add each other from the panel.
 *
 *   npm run admin -- +919876543210 "Full Name"
 */
import { config } from '../config.js';
import { migrate } from './migrate.js';
import { pool, tx } from './pool.js';
import { officeCode } from '../services/auth.service.js';
import * as audit from '../repos/audit.repo.js';
import * as users from '../repos/users.repo.js';

const [phone = '', name = ''] = process.argv.slice(2);

async function main() {
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error('Usage: npm run admin -- +919876543210 "Full Name"');
  await migrate();
  await tx(async (c) => {
    let user = await users.findByPhone(phone, c);
    if (user && !user.is_staff) throw new Error(`${phone} is a family account. Admins need a separate work number.`);
    if (user?.disabled_at) throw new Error(`The account for ${phone} is closed. Reopen it from the panel.`);
    if (!user && name.trim().length < 2) throw new Error('This number is new, so add the person’s name too.');
    user ??= await users.createUser({ phone, fullName: name.trim(), isStaff: true }, c);
    await c.query('update users set is_admin = true where id = $1', [user!.id]);
    await audit.record({ action: 'admin.staff.update', entity: 'user', entityId: user!.id, diff: { name: user!.full_name, is_admin: true, from: 'command line' } }, c);
    console.log(`${user!.full_name} (${phone}) is now an admin.`);
  });
  if (config.SMS_PROVIDER === 'office') {
    const { code } = await officeCode(phone);
    console.log(`Sign-in code: ${code} (works once, for ${config.OFFICE_CODE_TTL_MIN} minutes)`);
  }
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => pool.end());
