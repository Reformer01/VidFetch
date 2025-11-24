// Vercel serverless function for video download
const { spawn } = require('child_process');

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { url, quality, type } = req.query; 

  if (!url) {
    return res.status(400).send('URL required');
  }

  try {
    // For Vercel serverless, return error since yt-dlp is not available
    return res.status(503).json({ 
      error: 'Video downloading is not available in serverless environment. Please use the local backend for full functionality.',
      message: 'Serverless deployment has limited functionality. Run locally with node vidfetch-backend/server.js for full features.'
    });

  } catch (error) {
    console.error('Stream Error:', error);
    if (!res.headersSent) res.status(500).send('Download failed');
  }
}
