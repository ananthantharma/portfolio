/* eslint-disable object-curly-spacing */
import {NextApiRequest, NextApiResponse} from 'next';
import {getServerSession} from 'next-auth/next';

import {authOptions} from '@/lib/auth';

import dbConnect from '../../../lib/dbConnect';
import Password from '../../../models/Password';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await getServerSession(req, res, authOptions);

  if (!session || !session.user?.email) {
    return res.status(401).json({error: 'Not authenticated'});
  }
  if (!session.user.secureLoginEnabled) {
    return res.status(403).json({error: 'You do not have access to this feature.'});
  }

  // Connect to the database
  await dbConnect();

  if (req.method === 'GET') {
    try {
      const passwords = await Password.find({userEmail: session.user.email}).sort({createdAt: -1}).lean();
      return res.status(200).json(passwords);
    } catch (error) {
      return res.status(500).json({error: 'Failed to fetch passwords'});
    }
  } else if (req.method === 'POST') {
    try {
      const {title, site, username, password, notes} = req.body;
      if (!title) {
        return res.status(400).json({error: 'Title is required'});
      }

      const newPassword = await Password.create({
        userEmail: session.user.email,
        title,
        site,
        username,
        password, // In a real app, encrypt this!
        notes,
      });

      return res.status(201).json(newPassword);
    } catch (error) {
      return res.status(500).json({error: 'Failed to create password'});
    }
  } else {
    res.setHeader('Allow', ['GET', 'POST']);
    res.status(405).end(`Method ${req.method} Not Allowed`);
  }
}
