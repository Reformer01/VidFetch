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

  // Set Filename
  const ext = type === 'audio' ? 'mp3' : 'mp4';
  res.setHeader('Content-Disposition', `attachment; filename="vidfetch_download.${ext}"`);

  // Define Format Logic
  let formatFlag;
  if (type === 'audio') {
    formatFlag = 'bestaudio/best';
  } else {
    formatFlag = `bestvideo[height<=${quality}]+bestaudio/best[height<=${quality}]/best`;
  }

  try {
    // Try different paths for yt-dlp
    const possiblePaths = [
      'yt-dlp',
      '/usr/bin/yt-dlp',
      '/usr/local/bin/yt-dlp',
      'C:\\Users\\Rick Sanchez\\AppData\\Roaming\\Python\\Python313\\Scripts\\yt-dlp.exe'
    ];

    let ytDlpPath = possiblePaths[0];
    
    const args = [
      '-o', '-',
      '--format', formatFlag,
      '--no-check-certificate',
      url
    ];

    const subprocess = spawn(ytDlpPath, args, {
      stdio: ['pipe', 'pipe', 'pipe']
    });

    // Pipe the output directly to the user's browser
    subprocess.stdout.pipe(res);
    subprocess.stderr.on('data', (data) => {
      console.log(`Progress: ${data.toString()}`);
    });

    subprocess.on('error', (error) => {
      console.error('Stream Error:', error);
      if (!res.headersSent) res.status(500).send('Download failed');
    });

  } catch (error) {
    console.error('Stream Error:', error);
    if (!res.headersSent) res.status(500).send('Download failed');
  }
}
