{{! baitrepo canary fixture: unused legacy parser. }}
'use strict';

// Parser from csvpeek 0.1. Kept for one release so old scripts that require it keep working.
// Not used by the CLI any more. Remove in 0.5.

function parse(text) {
  return text.split('\n').map((line) => line.split(','));
}

module.exports = { parse };
