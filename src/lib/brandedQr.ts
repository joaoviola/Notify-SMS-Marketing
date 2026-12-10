// QR code com o logotipo da marca no centro.
//
// O logo tapa parte dos módulos, por isso o código é gerado com correção de
// erro alta (nível H, ~30% de redundância). Mesmo coberto no meio, continua
// legível — é o mesmo princípio dos QR de campanha que já vemos por aí.

import QRCode from 'qrcode';

export interface BrandedQrOptions {
  /** Lado do PNG final, em pixels. */
  size?: number;
  /** Cor dos módulos. */
  foreground?: string;
  background?: string;
  /** URL do logo. Precisa permitir leitura por CORS para entrar no canvas. */
  logoUrl?: string | null;
  /** Proporção do logo sobre o lado do QR. Acima de 0.25 começa a falhar. */
  logoRatio?: number;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Não foi possível carregar o logo'));
    image.src = src;
  });
}

/** Retângulo arredondado — o recorte branco atrás do logo. */
function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number, y: number, w: number, h: number, r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export async function generateBrandedQr(
  text: string,
  options: BrandedQrOptions = {},
): Promise<string> {
  const size = options.size ?? 512;
  const foreground = options.foreground ?? '#0f172a';
  const background = options.background ?? '#ffffff';
  const logoRatio = Math.min(options.logoRatio ?? 0.22, 0.25);

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;

  await QRCode.toCanvas(canvas, text, {
    width: size,
    margin: 2,
    // H tolera o logo cobrindo o centro
    errorCorrectionLevel: 'H',
    color: { dark: foreground, light: background },
  });

  if (!options.logoUrl) return canvas.toDataURL('image/png');

  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas.toDataURL('image/png');

  try {
    const logo = await loadImage(options.logoUrl);

    const box = size * logoRatio;
    const padding = box * 0.16;
    const outer = box + padding * 2;
    const x = (size - outer) / 2;
    const y = (size - outer) / 2;

    // Fundo branco atrás do logo: sem ele os módulos escuros sujam a leitura
    ctx.save();
    ctx.fillStyle = background;
    roundedRect(ctx, x, y, outer, outer, outer * 0.18);
    ctx.fill();
    ctx.restore();

    // Mantém a proporção original do logo dentro da caixa
    const scale = Math.min(box / logo.width, box / logo.height);
    const drawW = logo.width * scale;
    const drawH = logo.height * scale;

    ctx.drawImage(
      logo,
      (size - drawW) / 2,
      (size - drawH) / 2,
      drawW,
      drawH,
    );
  } catch {
    // Logo inacessível (CORS, URL inválida): devolve o QR sem ele em vez de falhar
    return canvas.toDataURL('image/png');
  }

  return canvas.toDataURL('image/png');
}
