// domutils 4 no longer re-exports the node type checks of domhandler, and
// cheerio-select 2.1.0 still calls them. This puts them back.
export * from "domutils-patched";
export {
  hasChildren,
  isCDATA,
  isComment,
  isDocument,
  isTag,
  isText,
} from "domhandler";
