/** What the browser may send as a logo or banner. It shrinks pictures to JPEG first. */
export const MAX_PICTURE_BYTES = 900_000;

/** Real JPEG bytes, whatever the file calls itself. */
export function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length > 100 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

/** Where to draw a picture so it fills the box, zoomed and moved without leaving gaps. */
export function placePicture(
  picture: { width: number; height: number },
  box: { width: number; height: number },
  zoom: number,
  move: { x: number; y: number },
): { x: number; y: number; width: number; height: number } {
  const scale = Math.max(box.width / picture.width, box.height / picture.height) * Math.max(1, zoom);
  const width = picture.width * scale;
  const height = picture.height * scale;
  const keep = (at: number, size: number, room: number) => Math.min(0, Math.max(room - size, at));
  return {
    x: keep((box.width - width) / 2 + move.x, width, box.width),
    y: keep((box.height - height) / 2 + move.y, height, box.height),
    width,
    height,
  };
}

export function lookInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (/^\d{1,4}$/.test(words[0] ?? '')) return words[0];
  return words.slice(0, 3).map((word) => word[0].toUpperCase()).join('');
}
