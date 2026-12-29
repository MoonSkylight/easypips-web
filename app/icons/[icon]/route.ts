import {
  ICON_192_WEBP_BASE64,
  ICON_512_WEBP_BASE64,
  ICON_MASKABLE_512_WEBP_BASE64,
} from "../../../lib/pwaIcons";

/* PWA manifest icons at exact sizes (192 / 512 / maskable 512), gold
   bull-and-bear logo on black. Served from base64 WebP in lib/pwaIcons.ts
   because the GitHub snapshot push carries UTF-8 text only, so binary
   PNG icon files cannot be committed through it. Chrome/Edge accept
   WebP manifest icons and rasterise them for desktop/taskbar/Start. */
const ICONS: Record<string, string> = {
  "icon-192.webp": ICON_192_WEBP_BASE64,
  "icon-512.webp": ICON_512_WEBP_BASE64,
  "icon-maskable-512.webp": ICON_MASKABLE_512_WEBP_BASE64,
};

export function generateStaticParams() {
  return Object.keys(ICONS).map((icon) => ({ icon }));
}

export const dynamic = "force-static";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ icon: string }> }
) {
  const { icon } = await params;
  const base64 = ICONS[icon];
  if (!base64) return new Response("Not found", { status: 404 });
  return new Response(Buffer.from(base64, "base64"), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
