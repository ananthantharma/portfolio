import '@/models/NotePage'; // The note a task belongs to, and its section, are filled in
import '@/models/NoteSection';

import ToDo, {VENDOR_POPULATE} from '@/models/ToDo';

/** Tasks that were completed longer ago than this stay out of the list until they are asked for. */
const DONE_WINDOW_DAYS = 30;

/** Someone's tasks, the newest first, and how many older completed ones were left out. */
export async function listTasks(userEmail: string, includeOlderDone = false) {
  const cutoff = new Date(Date.now() - DONE_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  // Tasks completed before completedAt existed fall back to their last update time
  const recentOrOpen = {
    $or: [
      {isCompleted: {$ne: true}, status: {$ne: 'done'}},
      {completedAt: {$gte: cutoff}},
      {completedAt: null, updatedAt: {$gte: cutoff}},
    ],
  };
  const olderDone = {
    $and: [
      {$or: [{isCompleted: true}, {status: 'done'}]},
      {$or: [{completedAt: {$lt: cutoff}}, {completedAt: null, updatedAt: {$lt: cutoff}}]},
    ],
  };
  // The list and the count of older completed tasks are independent: run them together
  const [tasks, olderDoneCount] = await Promise.all([
    ToDo.find({userEmail, ...(includeOlderDone ? {} : recentOrOpen)})
      .select('-attachments.data') // Exclude heavy data to prevent 2GB transfers
      .sort({createdAt: -1})
      .populate({
        path: 'sourcePageId',
        select: 'title sectionId',
        match: {userEmail},
        populate: {
          path: 'sectionId',
          select: 'categoryId',
          match: {userEmail},
        },
      })
      .populate(VENDOR_POPULATE(userEmail))
      .lean(),
    // How many older completed tasks were left out, so the list can offer to load them
    includeOlderDone
      ? Promise.resolve(0)
      : ToDo.countDocuments({userEmail, ...olderDone}).catch(countError => {
          console.error('Could not count older completed To Dos:', countError);
          return 0;
        }),
  ]);
  return {doneWindowDays: DONE_WINDOW_DAYS, olderDoneCount, tasks};
}
