/**
 * Which backend a DEV build talks to. `npm run start:prod` makes Metro pick
 * devTarget.prod.ts instead (metro.config.js). Release builds ignore both: see env.ts.
 */
export const DEV_TARGET: string = 'lt1';
