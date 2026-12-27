import type {NextApiRequest, NextApiResponse} from 'next';

import dbConnect from '@/lib/dbConnect';
import {requireApiUser} from '@/lib/requireUser';
import {tableScope} from '@/lib/tableOwner';
import TableDoc from '@/models/TableDoc';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await requireApiUser(req, res, 'notesEnabled');
  if (!session) return;

  await dbConnect();

  if (req.method === 'GET') {
    try {
      const tables = await TableDoc.find(tableScope(session), 'name createdAt updatedAt').sort({updatedAt: -1}).lean();
      res.status(200).json({success: true, data: tables});
    } catch (error) {
      res.status(500).json({success: false, error: 'Failed to fetch tables'});
    }
  } else if (req.method === 'POST') {
    try {
      const {name, columns, rows} = req.body;
      const newTable = await TableDoc.create({name, columns, rows, userEmail: (session.user?.email || '').toLowerCase()});
      res.status(201).json({success: true, data: newTable});
    } catch (error) {
      res.status(400).json({success: false, error: 'Failed to create table'});
    }
  } else {
    res.status(405).json({success: false, message: 'Method not allowed'});
  }
}
