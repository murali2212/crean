import { useEffect, useRef } from 'react';
import type { ProjectPreview } from '../data';

const url = (path: string) => import.meta.env.BASE_URL + path;

/**
 * What the project is working on right now: a short muted video loop (a render in progress, the last minute
 * of the session), or a still frame with a slow pan and zoom so it still feels alive.
 * `playing` false shows the first frame only (cards play on hover, like a streaming app).
 */
export function Preview({ preview, playing }: { preview: ProjectPreview; playing: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (playing) v.play().catch(() => {}); // autoplay can be refused; the poster frame stays
    else v.pause();
  }, [playing]);

  if (preview.video) {
    return (
      <video ref={video} className="preview" src={url(preview.video)} poster={url(preview.image)}
        muted loop playsInline preload={playing ? 'auto' : 'metadata'} aria-hidden="true" />
    );
  }
  return <div className={'preview preview-still' + (playing ? ' moving' : '')} style={{ backgroundImage: `url(${url(preview.image)})` }} aria-hidden="true" />;
}
