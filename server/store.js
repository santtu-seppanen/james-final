// James's state files. The power is often just switched off, so a file is
// never written in place: the new one is on the disk before it takes over.
const fs = require('fs');

function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') console.log('Could not read ' + file + ': ' + e.message);
    return fallback;
  }
}

function writeJson(file, value) {
  const tmp = file + '.' + process.pid + '.tmp'; // cloud-sync writes some of the same files
  const fd = fs.openSync(tmp, 'w');
  try {
    fs.writeSync(fd, JSON.stringify(value));
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
}

module.exports = {readJson, writeJson};
