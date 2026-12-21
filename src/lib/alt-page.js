/* The /<slug>/alternatives page: names, picks and the head (title, H1,
   description), built from app data only. */

/* The name the page leads with: the app's searchName (the shorter name
   people search for) when it has one, else its display name (first of a
   pair). The full product name still appears on the page. */
export function altSearchName(app) {
  return app.searchName ?? app.name.split(' / ')[0];
}
