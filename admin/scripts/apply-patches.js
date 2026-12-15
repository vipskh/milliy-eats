// After npm install: our changes to react-native-yamap-plus (it does not pass the traffic of a route to JavaScript): the road's
// jamSegments as `jams` in each driving section (see patches/). Only for the version the file was made from.
const fs = require('fs');
const path = require('path');
try {
  const root = path.join(__dirname, '..');
  const lib = path.join(root, 'node_modules', 'react-native-yamap-plus');
  const version = JSON.parse(fs.readFileSync(path.join(lib, 'package.json'), 'utf8')).version;
  if (version !== '6.13.0') {
    console.warn('apply-patches: react-native-yamap-plus is ' + version + ', the patch is for 6.13.0: redo it by hand (patches/)');
  } else {
    fs.copyFileSync(path.join(root, 'patches', 'react-native-yamap-plus', 'TransportModuleImpl.kt'), path.join(lib, 'android', 'src', 'mapkit', 'full', 'TransportModuleImpl.kt'));
    // a marker with a view inside (the pin's time label) is drawn after the layout pass, not before its text is in (MarkerView.kt)
    fs.copyFileSync(path.join(root, 'patches', 'react-native-yamap-plus', 'MarkerView.kt'), path.join(lib, 'android', 'src', 'main', 'java', 'ru', 'yamap', 'view', 'MarkerView.kt'));
    console.log('apply-patches: react-native-yamap-plus 6.13.0 patched');
  }
} catch (e) {
  console.warn('apply-patches: ' + e.message);
}
