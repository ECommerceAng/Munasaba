/** Takes `count` evenly spaced frames from a video as JPEG data URLs (the AI reads photos, not video). */
export async function videoFrames(file: File, count = 3): Promise<string[]> {
  if (!file.type.startsWith('video/') || file.size > 100 * 1024 * 1024)
    throw new Error('Choose a video smaller than 100 MB.');
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  video.src = url;
  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadeddata = () => resolve();
      video.onerror = () => reject(new Error('This video cannot be read. Try an MP4 or a photo.'));
    });
    const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    const scale = Math.min(1, 1024 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Your browser cannot prepare this video.');
    const frames: string[] = [];
    for (let i = 1; i <= count; i++) {
      await new Promise<void>((resolve) => {
        video.onseeked = () => resolve();
        video.currentTime = (duration * i) / (count + 1);
      });
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      frames.push(canvas.toDataURL('image/jpeg', 0.85));
    }
    return frames;
  } finally {
    URL.revokeObjectURL(url);
  }
}
