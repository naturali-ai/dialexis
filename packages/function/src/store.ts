import type { DiscussionEvent } from '@naturali/dialexis';

export type Debate = { topic: string; events: DiscussionEvent[] };

/** Where debates are kept. `version` is what a write replaces; `null`, none. */
export type Store = {
  read: (id: string) => Promise<{ debate: Debate; version: number } | null>;
  /** Answers `false`, writing nothing, when the debate is at another version. */
  write: (args: {
    id: string;
    debate: Debate;
    version: number | null;
  }) => Promise<boolean>;
};

type ApiError = { error: { code: string; message: string } };
type Answer<T> = Promise<{ data?: T; error?: ApiError }>;
type ItemPath = { project_id: string; collection_id: string; key: string };

/** The part of naturali's SDK used here, which the function is given signed in. */
export type Naturali = {
  collections: {
    getCollectionItem: (args: {
      path: ItemPath;
    }) => Answer<{ data: Record<string, unknown>; version: number }>;
    putCollectionItem: (args: {
      path: ItemPath;
      body: { data: Record<string, unknown>; expected_version?: number };
    }) => Answer<unknown>;
  };
};

export const collectionStore = (args: {
  naturali: Naturali;
  project_id: string;
  collection_id: string;
}): Store => {
  const { naturali, project_id, collection_id } = args;
  const path = (key: string) => ({ project_id, collection_id, key });
  return {
    read: async (id) => {
      const { data, error } = await naturali.collections.getCollectionItem({
        path: path(id),
      });
      if (error?.error.code === 'RESOURCE_NOT_FOUND') return null;
      if (error || !data) throw new Error(error?.error.message ?? 'No answer.');
      return { debate: data.data as Debate, version: data.version };
    },
    write: async ({ id, debate, version }) => {
      const { error } = await naturali.collections.putCollectionItem({
        path: path(id),
        body: {
          data: debate,
          ...(version === null ? {} : { expected_version: version }),
        },
      });
      if (error?.error.code === 'VERSION_CONFLICT') return false;
      if (error) throw new Error(error.error.message);
      return true;
    },
  };
};
