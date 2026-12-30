/**
 * Loaded before server.ts by scripts/stand-in.ts, and only there. Two walls between the stand-in and anything real:
 *   1. the .env file is never read;
 *   2. every connection that would leave this computer is refused, and printed.
 */
const net = require('node:net');

require('dotenv').config = () => ({ parsed: {} });

const HERE = /^(localhost|127(\.\d+){3}|::1|::ffff:127(\.\d+){3})$/i;
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function guarded(...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const host = typeof first === 'object' && first ? (first.path ? 'localhost' : first.host ?? 'localhost') : typeof args[1] === 'string' ? args[1] : 'localhost';
  if (!HERE.test(host)) {
    console.error(`[stand-in] REFUSED a connection to ${host}`);
    process.nextTick(() => this.destroy(Object.assign(new Error(`stand-in: no connection to ${host}`), { code: 'ECONNREFUSED' })));
    return this;
  }
  return connect.apply(this, args);
};
console.log('[stand-in] Guard on: .env is not read, only this computer can be reached.');
