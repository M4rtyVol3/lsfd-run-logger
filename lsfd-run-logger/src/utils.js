import { DateTime } from 'luxon';
import db from './db.js';

export const nowISO = (tz = 'Europe/Prague') => DateTime.now().setZone(tz).toISO();
export const fmt = (dateISO, tz = 'Europe/Prague') =>
  DateTime.fromISO(dateISO).setZone(tz).toFormat('dd.MM.yyyy HH:mm:ss');

const pad6 = (n) => n.toString().padStart(6, '0');

export const nextSeq = () => {
  const get = db.prepare("SELECT value FROM meta WHERE key='seq'");
  const set = db.prepare("UPDATE meta SET value = ? WHERE key='seq'");
  const row = get.get();
  let n = parseInt(row?.value ?? '0', 10) || 0;
  n = (n % 999999) + 1;
  set.run(String(n));
  return n;
};

export const makeIncidentId = () => `RUN-${pad6(nextSeq())}`;
