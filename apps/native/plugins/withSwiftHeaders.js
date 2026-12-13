const { copyFileSync, mkdirSync } = require("node:fs");
const { dirname, join } = require("node:path");
const { IOSConfig, withDangerousMod } = require("expo/config-plugins");

// Expo regenerates the Xcode project. Keep the template outside ios/.
module.exports = function withSwiftHeaders(config) {
  return withDangerousMod(config, [
    "ios",
    async (mod) => {
      const project = IOSConfig.Paths.getPBXProjectPath(
        mod.modRequest.projectRoot,
      );
      const shared = join(dirname(project), "xcshareddata");
      mkdirSync(shared, { recursive: true });
      const filename = "IDETemplateMacros.plist";
      copyFileSync(
        join(__dirname, "../templates", filename),
        join(shared, filename),
      );
      return mod;
    },
  ]);
};
