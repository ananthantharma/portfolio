import {NextRequest, NextResponse} from 'next/server';
import {getServerSession} from 'next-auth';
import {authOptions} from '@/lib/auth';
import {checkRateLimit, getClientIp} from '@/lib/rate-limit';
import {PDFDocument} from 'pdf-lib';
import * as XLSX from 'xlsx';
import * as mammoth from 'mammoth';

const MAX_FILES = 5;
const MAX_FILE_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = ['.pdf', '.xlsx', '.docx', '.txt', '.md'];

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({error: 'Unauthorized'}, {status: 401});
  }
  const rl = checkRateLimit(`pdf-autofill-extract:${getClientIp(req)}`, 10, 60_000);
  if (rl.limited) {
    return NextResponse.json({error: 'Too many requests. Please try again shortly.'}, {status: 429});
  }

  const formData = await req.formData();
  const files = formData.getAll('files') as File[];
  if (!files || files.length === 0) {
    return NextResponse.json({error: 'No files uploaded'}, {status: 400});
  }
  if (files.length > MAX_FILES) {
    return NextResponse.json({error: `Too many files (max ${MAX_FILES})`}, {status: 400});
  }
  for (const f of files) {
    const name = f.name.toLowerCase();
    if (!ALLOWED_EXTENSIONS.some(ext => name.endsWith(ext))) {
      return NextResponse.json({error: `Unsupported file type: ${f.name}`}, {status: 400});
    }
    if (f.size > MAX_FILE_BYTES) {
      return NextResponse.json({error: `${f.name} is larger than 10 MB`}, {status: 400});
    }
  }

  const out: any[] = [];
  for (const f of files) {
    const buf = Buffer.from(await f.arrayBuffer());
    let text = '';
    if (f.name.toLowerCase().endsWith('.pdf')) {
      const doc = await PDFDocument.load(buf, {ignoreEncryption: true});
      const total = doc.getForm().getFields().length;
      text = `PDF form with ${total} fields.`;
    } else if (f.name.toLowerCase().endsWith('.xlsx')) {
      const workbook = XLSX.read(buf, {type: 'buffer'});
      const sheets = workbook.SheetNames;
      text = `XLSX workbook with ${sheets.length} sheets: ${sheets.join(', ')}.`;
    } else if (f.name.toLowerCase().endsWith('.docx')) {
      const docx = await mammoth.extractRawText({buffer: buf});
      text = docx.value.slice(0, 8000);
    } else {
      text = await f.text();
    }
    out.push({name: f.name, size: f.size, type: f.type, text});
  }

  return NextResponse.json({files: out});
}
