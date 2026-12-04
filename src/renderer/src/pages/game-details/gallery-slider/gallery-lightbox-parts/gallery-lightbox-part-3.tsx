import { createPortal } from "react-dom";
import "../gallery-lightbox.scss";
import { GalleryLightboxContent } from "./gallery-lightbox-part-2";
import type { GalleryLightboxProps } from "./gallery-lightbox-part-1";

export function GalleryLightbox({
  visible,
  ...props
}: Readonly<GalleryLightboxProps>) {
  if (!visible) return null;

  return createPortal(<GalleryLightboxContent {...props} />, document.body);
}
