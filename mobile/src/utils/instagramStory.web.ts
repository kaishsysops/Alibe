// The website can't open Instagram's Story editor directly: the browser's
// share menu (with the picture) is the way in.
export const instagramStoriesReady = async () => false;
export const postInstagramStory = async (_imageUri: string, _link: string) => false;
