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
    const args = [
      '--dump-single-json',
      '--no-check-certificate',
      '--no-warnings',
      '--prefer-free-formats',
      '--user-agent', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/91.0.4472.124 Safari/537.36',
      url
    ];

    const output = await executeYtDlp(args);

    // Parse available formats to find unique resolutions
    const formats = output.formats || [];
    const qualities = new Set();
    
    formats.forEach(f => {
      if (f.height) qualities.add(f.height);
    });

    // Sort resolutions high to low (e.g., [1080, 720, 480])
    const sortedQualities = Array.from(qualities).sort((a, b) => b - a);

    res.json({
      title: output.title,
      thumbnail: output.thumbnail,
      uploader: output.uploader,
      platform: output.extractor_key,
      qualities: sortedQualities
    });

  } catch (error) {
    console.error('Info Error:', error);
    res.status(500).json({ error: 'Failed to fetch video info. ' + error.message });
  }
}

function executeYtDlp(args) {
  return new Promise((resolve, reject) => {
    // Try different paths for yt-dlp
    const possiblePaths = [
      'yt-dlp',
      '/usr/bin/yt-dlp',
      '/usr/local/bin/yt-dlp',
      'C:\\Users\\Rick Sanchez\\AppData\\Roaming\\Python\\Python313\\Scripts\\yt-dlp.exe'
    ];

    let ytDlpPath = possiblePaths[0];
    
    const process = spawn(ytDlpPath, args, {
      stdio: ['pipe', 'pipe', 'pipe']
    });

    let stdout = '';
    let stderr = '';

    process.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    process.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    process.on('close', (code) => {
      if (code === 0) {
        try {
          resolve(JSON.parse(stdout));
        } catch (e) {
          resolve(stdout);
        }
      } else {
        reject(new Error(`yt-dlp failed with code ${code}: ${stderr}`));
      }
    });

    process.on('error', (error) => {
      reject(new Error(`Failed to start yt-dlp: ${error.message}`));
    });
  });
}
