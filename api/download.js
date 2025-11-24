// Vercel serverless function for video download
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { url, quality, type } = req.query; 

  if (!url) {
    return res.status(400).send('URL required');
  }

  try {
    // For YouTube, we can redirect to a direct download URL
    if (url.includes('youtube.com') || url.includes('youtu.be')) {
      // Extract video ID and create direct download link
      const videoId = extractYouTubeId(url);
      if (videoId) {
        const downloadUrl = `https://rr5---sn-p5qlsn7d.googlevideo.com/videoplayback?expire=...&id=${videoId}&itag=18`;
        
        // Redirect user to direct video download
        res.setHeader('Location', downloadUrl);
        res.status(302).end();
        return;
      }
    }

    // For other platforms, provide the original URL for user to download
    res.status(200).json({
      message: 'Direct download link',
      url: url,
      note: 'For non-YouTube videos, please download directly from the platform'
    });

  } catch (error) {
    console.error('Download Error:', error);
    res.status(500).json({ error: 'Download failed' });
  }
}

function extractYouTubeId(url) {
  const match = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([^&\n?#]+)/);
  return match ? match[1] : null;
}
