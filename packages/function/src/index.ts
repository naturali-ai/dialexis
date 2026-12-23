import { run } from './debate.js';
import { collectionStore, type Naturali } from './store.js';

type Context = { naturali: Naturali; project_id: string };

/** The function naturali runs. The tool pins all of the input but the move. */
export default (
  { collection, ...input }: { collection: string },
  context: Context
) =>
  run({
    store: collectionStore({ ...context, collection_id: collection }),
    input,
  });
