import { YOUTUBE_INTRO_VIDEO_ID } from "../../lib/seo";

/* FXDADY professional introduction video, embedded from the official
   YouTube channel. youtube-nocookie + lazy loading keep pages fast;
   the visitor presses play (no autoplay with sound). */
export default function IntroVideo({
  className = "",
  fill = false,
  videoId = YOUTUBE_INTRO_VIDEO_ID,
  title = "FXDADY introduction — free gold and forex signals",
}: {
  className?: string;
  videoId?: string;
  title?: string;
  /* fill: stretch to a positioned parent (Live Stream player) instead of
     keeping its own 16:9 box (Home panel). */
  fill?: boolean;
}) {
  return (
    <div
      className={`relative w-full overflow-hidden bg-black ${fill ? "h-full" : "aspect-video"} ${className}`}
    >
      <iframe
        title={title}
        src={`https://www.youtube-nocookie.com/embed/${videoId}?rel=0`}
        className="absolute inset-0 h-full w-full"
        loading="lazy"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        referrerPolicy="strict-origin-when-cross-origin"
        allowFullScreen
      />
    </div>
  );
}
