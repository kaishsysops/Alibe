// require() of a bundled image gives its asset number.

// Stock photography bundled with the app (Unsplash, free for commercial use
// under the Unsplash License; no attribution required). Chosen for island
// life: no brand logos, real things people buy and sell here. Sized for where
// they show (assets/photos, ~50 KB each).

// A top-level category's photo when nothing in it has a photo yet.
export const CATEGORY_PHOTOS: Record<string, number> = {
  electronics: require("../../assets/photos/cat-electronics.jpg"),
  vehicles: require("../../assets/photos/cat-vehicles.jpg"),
  property: require("../../assets/photos/cat-property.jpg"),
  "home-garden": require("../../assets/photos/cat-home-garden.jpg"),
  furniture: require("../../assets/photos/cat-furniture.jpg"),
  fashion: require("../../assets/photos/cat-fashion.jpg"),
  "health-beauty": require("../../assets/photos/cat-health-beauty.jpg"),
  "baby-kids": require("../../assets/photos/cat-baby-kids.jpg"),
  "sports-hobbies": require("../../assets/photos/cat-sports-hobbies.jpg"),
  "books-office": require("../../assets/photos/cat-books-office.jpg"),
  pets: require("../../assets/photos/cat-pets.jpg"),
  business: require("../../assets/photos/cat-business.jpg"),
  services: require("../../assets/photos/cat-services.jpg"),
  jobs: require("../../assets/photos/cat-jobs.jpg"),
  // Older top-level categories still in the database.
  "beauty-health": require("../../assets/photos/cat-health-beauty.jpg"),
  "boats-marine": require("../../assets/photos/cat-boats.jpg"),
  "fishing-diving": require("../../assets/photos/cat-fishing.jpg"),
  hobbies: require("../../assets/photos/cat-hobbies.jpg"),
  sports: require("../../assets/photos/cat-sports.jpg"),
};

// Welcome slides, in order.
export const WELCOME_PHOTOS: number[] = [
  require("../../assets/photos/welcome-islands.jpg"),
  require("../../assets/photos/welcome-sell.jpg"),
  require("../../assets/photos/welcome-near.jpg"),
  require("../../assets/photos/welcome-chat.jpg"),
  require("../../assets/photos/welcome-alerts.jpg"),
  require("../../assets/photos/welcome-safety.jpg"),
  require("../../assets/photos/welcome-trust.jpg"),
  require("../../assets/photos/welcome-boost.jpg"),
  require("../../assets/photos/welcome-premium.jpg"),
];

// Home collections: a cover photo and the category it opens.
export type Collection = { key: string; title: string; text: string; photo: number; categorySlug: string; categoryName: string };
export const COLLECTIONS: Collection[] = [
  { key: "diving", title: "Dive and snorkel", text: "Fins, masks and wetsuits", photo: require("../../assets/photos/col-diving.jpg"), categorySlug: "diving", categoryName: "Diving & snorkelling" },
  { key: "home", title: "Set up your home", text: "Sofas, tables and lamps", photo: require("../../assets/photos/col-home.jpg"), categorySlug: "furniture", categoryName: "Furniture" },
  { key: "school", title: "Back to school", text: "Books, bags and supplies", photo: require("../../assets/photos/col-school.jpg"), categorySlug: "school-supplies", categoryName: "School books & supplies" },
  { key: "ride", title: "Get around", text: "Cycles and e-bikes", photo: require("../../assets/photos/col-ride.jpg"), categorySlug: "bicycles", categoryName: "Bicycles & e-bikes" },
  { key: "kids", title: "For little ones", text: "Toys, prams and clothes", photo: require("../../assets/photos/col-kids.jpg"), categorySlug: "baby-kids", categoryName: "Baby & kids" },
  { key: "fitness", title: "Get fit at home", text: "Weights, mats and bikes", photo: require("../../assets/photos/col-fitness.jpg"), categorySlug: "fitness", categoryName: "Gym & fitness" },
];
