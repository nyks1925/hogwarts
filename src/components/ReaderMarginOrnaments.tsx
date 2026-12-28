interface ReaderMarginOrnamentsProps {
  visible: boolean;
}

const LEFT_MARGIN_IMAGES = [
  {
    src: '/assets/aistudio/41e1091de5b0d0a9f558a8124765abb4_c27f5595.jpg',
    alt: 'Sihir Bakanlığı Aranan Büyücü posteri',
    positionClass: 'object-center',
  },
  {
    src: '/assets/aistudio/673c0ae03a40cab4add585f5ad30f3ec_f924f352.jpg',
    alt: 'Gelecek Postası haber kupürleri kolajı',
    positionClass: 'object-center',
  },
  {
    src: '/assets/aistudio/c68bf11f54f1757d304008d9fc09db63_3d11a7c0.jpg',
    alt: 'Suluboya Hogwarts şatosu parşömeni',
    positionClass: 'object-center',
  },
  {
    src: '/assets/aistudio/5bd2d79bd999642bd191e7fe93dfdaff_346fc208.jpg',
    alt: 'Gelecek Postası Lord Voldemort manşet sayfası',
    positionClass: 'object-top',
  },
];

const RIGHT_MARGIN_IMAGES = [
  {
    src: '/assets/aistudio/be1aef52582f14bfb07713457e652204_0eefe977.jpg',
    alt: 'Çapulcu Haritası ayak izleri ve parşömen kurdelesi',
    positionClass: 'object-center',
  },
  {
    src: '/assets/aistudio/93db81c4d9adb3b45f45b128ccf0e820_3ecff7a6.jpg',
    alt: 'Gelecek Postası Dumbledore manşet sayfası',
    positionClass: 'object-center',
  },
  {
    src: '/assets/aistudio/16259f531e1bc3fca83f4679a4dc1b02_bc6b63e2.jpg',
    alt: 'Çapulcu Haritası Hogwarts planı',
    positionClass: 'object-center',
  },
];

/**
 * Eye-friendly low-opacity backdrop panels rendered along the left and right edges
 * of the reading screen using all parchment/Daily Prophet/Marauder's Map photos,
 * including the new Daily Prophet edition in the bottom-left margin space.
 * Strictly pointer-events: none so reading, text selection, and z-50 edge taps never collide.
 */
export function ReaderMarginOrnaments({visible}: ReaderMarginOrnamentsProps) {
  if (!visible) return null;

  return (
    <div
      aria-hidden="true"
      className="reader-margin-ornaments pointer-events-none fixed inset-x-0 top-14 bottom-20 z-[12] flex justify-between select-none overflow-hidden"
    >
      {/* Left Side Full-Height 4-Photo Stack (newest Daily Prophet edition at bottom-left) */}
      <div className="reader-margin-left-strip h-full w-12 sm:w-24 md:w-36 lg:w-52 xl:w-64 grid grid-rows-4">
        {LEFT_MARGIN_IMAGES.map((img) => (
          <div key={img.src} className="relative w-full h-full overflow-hidden">
            <img
              src={img.src}
              alt={img.alt}
              referrerPolicy="no-referrer"
              className={`w-full h-full object-cover ${img.positionClass}`}
            />
          </div>
        ))}
      </div>

      {/* Right Side Full-Height 3-Photo Stack */}
      <div className="reader-margin-right-strip h-full w-12 sm:w-24 md:w-36 lg:w-52 xl:w-64 grid grid-rows-3">
        {RIGHT_MARGIN_IMAGES.map((img) => (
          <div key={img.src} className="relative w-full h-full overflow-hidden">
            <img
              src={img.src}
              alt={img.alt}
              referrerPolicy="no-referrer"
              className={`w-full h-full object-cover ${img.positionClass}`}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
