import {createApp} from '../server.js';

let app;
export default async function handler(req,res) {
  try {
    app ||= createApp().catch(error => {app=null;throw error;});
    await (await app).handler(req,res);
  } catch {
    if (!res.headersSent) res.status(503).json({error:'Service configuration is unavailable.'});
  }
}
