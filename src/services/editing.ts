/**
 * Editing happens on the teacher's own computer, in the copy started with `npm run dev`. The deployed site only shows
 * the data, and its server refuses changes on its own.
 */
export const canEdit = () => process.env.NODE_ENV !== 'production';
