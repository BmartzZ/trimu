const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const ALLOWED_RAW_GALLERY_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
];

export function validateImageFile(file: File, maxBytes: number, maxLabel: string): void {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    throw new Error("Use apenas imagens JPG, PNG ou WebP.");
  }
  if (file.size === 0) {
    throw new Error("O arquivo selecionado está vazio.");
  }
  if (file.size > maxBytes) {
    throw new Error(`A imagem excede o limite de ${maxLabel}. Escolha um arquivo menor.`);
  }
}

/**
 * Redimensiona e comprime imagens no navegador antes do upload para o Supabase Storage.
 * Ao redesenhar no canvas, metadados EXIF/GPS da câmera são removidos automaticamente.
 */
export async function compressImageFile(
  file: File,
  options: {
    maxWidth: number;
    maxHeight: number;
    quality?: number;
    mode?: "cover" | "contain";
    maxInputBytes?: number;
    maxInputLabel?: string;
    allowHeic?: boolean;
  }
): Promise<File> {
  const allowed = options.allowHeic ? ALLOWED_RAW_GALLERY_TYPES : ALLOWED_IMAGE_TYPES;
  const maxBytes = options.maxInputBytes ?? 10 * 1024 * 1024;
  const maxLabel = options.maxInputLabel ?? "10 MB";

  if (!allowed.includes(file.type) && !/\.(heic|heif)$/i.test(file.name)) {
    throw new Error("Use apenas imagens JPG, PNG, WebP ou foto do iPhone (HEIC).");
  }
  if (file.size === 0) {
    throw new Error("O arquivo selecionado está vazio.");
  }
  if (file.size > maxBytes) {
    throw new Error(`A imagem excede o limite de ${maxLabel}. Escolha um arquivo menor.`);
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    if (file.type.includes("heic") || file.type.includes("heif") || /\.(heic|heif)$/i.test(file.name)) {
      throw new Error(
        "Seu navegador não conseguiu ler esta foto HEIC do iPhone. No iPhone, salve como JPG ou envie pelo Safari."
      );
    }
    throw new Error("Não foi possível abrir esta imagem. Tente JPG, PNG ou WebP.");
  }

  const { maxWidth, maxHeight, quality = 0.85, mode = "contain" } = options;

  let drawW = maxWidth;
  let drawH = maxHeight;
  let canvasW = maxWidth;
  let canvasH = maxHeight;
  let offsetX = 0;
  let offsetY = 0;

  if (mode === "cover") {
    const scale = Math.max(maxWidth / bitmap.width, maxHeight / bitmap.height);
    drawW = bitmap.width * scale;
    drawH = bitmap.height * scale;
    offsetX = (maxWidth - drawW) / 2;
    offsetY = (maxHeight - drawH) / 2;
  } else {
    const scale = Math.min(maxWidth / bitmap.width, maxHeight / bitmap.height, 1);
    canvasW = Math.max(1, Math.round(bitmap.width * scale));
    canvasH = Math.max(1, Math.round(bitmap.height * scale));
    drawW = canvasW;
    drawH = canvasH;
  }

  const canvas = document.createElement("canvas");
  canvas.width = canvasW;
  canvas.height = canvasH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    bitmap.close();
    throw new Error("Não foi possível processar a imagem no navegador.");
  }
  ctx.drawImage(bitmap, offsetX, offsetY, drawW, drawH);
  bitmap.close();

  const baseName = file.name.replace(/\.[^.]+$/, "") || "foto";

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) {
          resolve(b);
          return;
        }
        canvas.toBlob(
          (jpg) => (jpg ? resolve(jpg) : reject(new Error("Falha ao comprimir imagem."))),
          "image/jpeg",
          quality
        );
      },
      "image/webp",
      quality
    );
  });

  const ext = blob.type === "image/jpeg" ? "jpg" : "webp";
  return new File([blob], `${baseName}.${ext}`, { type: blob.type });
}

/**
 * Gera par leve para a Galeria (Etapa 1):
 * - main: até 1200px (visualização em tela cheia)
 * - thumb: até 480px (carregamento rápido no 4G)
 * Aceita originais até 10 MB e remove automaticamente GPS/EXIF via canvas.
 */
export async function prepareGalleryImagePair(file: File): Promise<{
  main: File;
  thumb: File;
}> {
  const [main, thumb] = await Promise.all([
    compressImageFile(file, {
      maxWidth: 1200,
      maxHeight: 1200,
      quality: 0.84,
      mode: "contain",
      maxInputBytes: 10 * 1024 * 1024,
      maxInputLabel: "10 MB",
      allowHeic: true,
    }),
    compressImageFile(file, {
      maxWidth: 480,
      maxHeight: 480,
      quality: 0.78,
      mode: "contain",
      maxInputBytes: 10 * 1024 * 1024,
      maxInputLabel: "10 MB",
      allowHeic: true,
    }),
  ]);
  return { main, thumb };
}
