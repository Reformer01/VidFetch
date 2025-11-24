// Vercel serverless function for video info
const { spawn } = require('child_process');

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { url } = req.body;
  if (!url) {
    return res.status(400).json({ error: 'URL required' });
  }

  try {
    // For Vercel serverless, we'll use a fallback approach
    // since yt-dlp binary is not available in serverless environment
    return res.status(503).json({ 
      error: 'Video downloading is not available in serverless environment. Please use the local backend for full functionality.',
      message: 'Serverless deployment has limited functionality. Run locally with node vidfetch-backend/server.js for full features.'
    });

  } catch (error) {
    console.error('Info Error:', error);
    res.status(500).json({ error: 'Failed to fetch video info. ' + error.message });
  }
}
