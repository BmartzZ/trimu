/**
 * Redimensiona e comprime imagens no navegador antes do upload para o Supabase Storage.
 * Mantém a qualidade nítida e garante arquivos leves (WebP/JPEG).
 */
export async function compressImageFile(
  file: File,
  options: {
    maxWidth: number;
    maxHeight: number;
    quality?: number;
    mode?: "cover" | "contain";
  }
): Promise<File> {
  const allowed = ["image/jpeg", "image/png", "image/webp"];
  if (!allowed.includes(file.type)) {
    throw new Error("Use apenas imagens JPG, PNG ou WebP.");
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error("A imagem selecionada é muito grande (máx. 10 MB).");
  }

  const bitmap = await createImageBitmap(file);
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

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Falha ao comprimir imagem."))),
      "image/webp",
      quality
    );
  });

  return new File([blob], `${file.name.replace(/\.[^.]+$/, "")}.webp`, {
    type: "image/webp",
  });
}
