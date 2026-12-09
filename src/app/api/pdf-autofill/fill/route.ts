import {NextRequest, NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth';
import {checkRateLimit, getClientIp} from '@/lib/rate-limit';
import {PDFDocument} from 'pdf-lib';

const MAX_FILE_BYTES = 10 * 1024 * 1024;

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  const rl = checkRateLimit(`pdf-autofill-fill:${getClientIp(req)}`, 10, 60_000);
  if (rl.limited) {
    return NextResponse.json({error: 'Too many requests. Please try again shortly.'}, {status: 429});
  }

  try {
    const formData = await req.formData();
    const pdf = formData.get('pdf') as File | null;
    const valuesRaw = formData.get('values');
    if (!pdf) return NextResponse.json({error: 'No PDF provided'}, {status: 400});
    if (!pdf.name.toLowerCase().endsWith('.pdf')) {
      return NextResponse.json({error: `Unsupported file type: ${pdf.name}`}, {status: 400});
    }
    if (pdf.size > MAX_FILE_BYTES) {
      return NextResponse.json({error: `${pdf.name} is larger than 10 MB`}, {status: 400});
    }
    if (!valuesRaw || typeof valuesRaw !== 'string') return NextResponse.json({error: 'values missing'}, {status: 400});
    const values = JSON.parse(valuesRaw) as Record<string, string>;
    const buf = Buffer.from(await pdf.arrayBuffer());
    const doc = await PDFDocument.load(buf, {ignoreEncryption: true});
    const form = doc.getForm();
    const fields = form.getFields();
    const unsupported: string[] = [];
    for (const field of fields) {
      const name = field.getName();
      if (name in values) {
        const value = values[name];
        try {
          if (typeof value === 'boolean') {
            if (field.constructor.name === 'PDFCheckBox') {
              (field as any).check();
            } else if (field.constructor.name === 'PDFRadioGroup') {
              (field as any).select(value ? 'Yes' : 'No');
            } else {
              (field as any).setText(value ? 'Yes' : 'No');
            }
          } else {
            if (field.constructor.name === 'PDFTextField') {
              (field as any).setText(value);
            } else if (field.constructor.name === 'PDFCheckBox') {
              value.toLowerCase() === 'true' ? (field as any).check() : (field as any).uncheck();
            } else if (field.constructor.name === 'PDFRadioGroup') {
              (field as any).select(value);
            } else if (field.constructor.name === 'PDFDropdown') {
              (field as any).select(value);
            }
          }
        } catch (e) {
          unsupported.push(name);
        }
      }
    }
    form.flatten();
    const bytes = await doc.save();
    return new NextResponse(bytes, {headers: {'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="filled-form.pdf"'}});
  } catch (err) {
    console.error(err);
    return NextResponse.json({error: 'Failed to fill form'}, {status: 500});
  }
}
