import {isValidObjectId} from 'mongoose';
import type {NextApiRequest, NextApiResponse} from 'next';

import dbConnect from '@/lib/dbConnect';
import {requireApiUser} from '@/lib/requireUser';
import {tableScope} from '@/lib/tableOwner';
import TableDoc from '@/models/TableDoc';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await requireApiUser(req, res, 'notesEnabled');
  if (!session) return;

  const id = String(req.query.id || '');
  if (!isValidObjectId(id)) return res.status(404).json({success: false, error: 'Table not found'});
  const mine = {_id: id, ...tableScope(session)};
  await dbConnect();

  if (req.method === 'GET') {
    try {
      const table = await TableDoc.findOne(mine).lean();
      if (!table) return res.status(404).json({success: false, error: 'Table not found'});
      res.status(200).json({success: true, data: table});
    } catch (error) {
      res.status(500).json({success: false, error: 'Failed to fetch table'});
    }
  } else if (req.method === 'PUT') {
    try {
      const {name, columns, rows} = req.body;
      const updatedTable = await TableDoc.findOneAndUpdate(mine, {name, columns, rows}, {new: true, runValidators: true}).lean();
      if (!updatedTable) return res.status(404).json({success: false, error: 'Table not found'});
      res.status(200).json({success: true, data: updatedTable});
    } catch (error) {
      res.status(400).json({success: false, error: 'Failed to update table'});
    }
  } else if (req.method === 'DELETE') {
    try {
      const deletedTable = await TableDoc.findOneAndDelete(mine).lean();
      if (!deletedTable) return res.status(404).json({success: false, error: 'Table not found'});
      res.status(200).json({success: true, data: {}});
    } catch (error) {
      res.status(400).json({success: false, error: 'Failed to delete table'});
    }
  } else {
    res.status(405).json({success: false, message: 'Method not allowed'});
  }
}
