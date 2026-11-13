export async function POST(req: Request): Promise<Response> {
  const target = new URL('/ket-qua#check-h', req.url);
  target.searchParams.set('shared', '1');
  try {
    const form = await req.formData();
    const parts = ['title', 'text', 'url']
      .map((k) => form.get(k))
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .map((v) => v.trim());
    const combinedText = parts.join('\n').slice(0, 1500);
    const media = form.get('media');
    const hadFile =
      typeof File !== 'undefined' && media instanceof File && media.size > 0;
    if (combinedText) {
      target.searchParams.set('sms', combinedText);
    } else if (hadFile) {
      target.searchParams.set('shared_file_cold', '1');
    }
  } catch {
    // Redirect cleanly to Quick Check if body cannot be parsed as multipart/form-data
  }
  return Response.redirect(target, 303);
}

export function GET(req: Request): Response {
  return Response.redirect(new URL('/ket-qua#check-h', req.url), 303);
}
