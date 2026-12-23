// The portals used to be at this address. A link from then still opens its page: what's after the #
// goes to where they are now. index.html pins this file by its hash.
if (location.hash.startsWith("#/")) {
  location.replace(document.querySelector('meta[name="portals"]').content + location.hash);
}
