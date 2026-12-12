const fs = require("node:fs");
const path = require("node:path");
const {
  PBXBuildFile,
  PBXCopyFilesBuildPhase,
  PBXNativeTarget,
  XcodeProject,
} = require("@bacons/xcode");
const { build } = require("@bacons/xcode/json");
const {
  AndroidConfig,
  IOSConfig,
  withAndroidManifest,
  withDangerousMod,
  withFinalizedMod,
  withProjectBuildGradle,
  withXcodeProject,
} = require("expo/config-plugins");

function removeLegacyWidgetTarget(project, bundleIdentifier) {
  const baseBundleIdentifier = bundleIdentifier.replace(/\.dev$/, "");
  const legacyIdentifiers = new Set([
    `${baseBundleIdentifier}.widgets`,
    `${baseBundleIdentifier}.dev.widgets`,
  ]);
  for (const target of [...project.rootObject.props.targets]) {
    if (
      target.props.name === "widget" &&
      legacyIdentifiers.has(
        target.getDefaultBuildSetting("PRODUCT_BUNDLE_IDENTIFIER"),
      )
    ) {
      // Shared Swift groups keep per-target membership exceptions. Remove the
      // retired target's exceptions before removing its model references.
      for (const object of [...project.values()]) {
        if (
          object.isa === "PBXFileSystemSynchronizedBuildFileExceptionSet" &&
          object.props.target?.uuid === target.uuid
        ) {
          object.removeFromProject();
        }
      }
      target.removeFromProject();
    }
  }
}

const WATCH_EMBED_PHASE = "Embed Foundation Extensions";

// The same test @bacons/apple-targets uses: watchOS, but not the Watch app.
function isWatchExtensionTarget(target) {
  const settings = target.getDefaultConfiguration().props.buildSettings;
  return (
    !target.isWatchOSTarget() &&
    (settings.SDKROOT === "watchos" || "WATCHOS_DEPLOYMENT_TARGET" in settings)
  );
}

// @bacons/apple-targets embeds a watch widget in the Watch app only when the
// Watch app target already exists. It registers one mod per target in folder
// order and Expo runs mods in reverse, so a fresh prebuild creates the widget
// first and falls back to the iPhone app's PlugIns, which the simulator and App
// Store reject. Later prebuilds never revisit the embed. Move every watchOS
// extension, and its build dependency, into the Watch app.
function embedWatchExtensionsInWatchApp(project) {
  const targets = project.rootObject.props.targets.filter((target) =>
    PBXNativeTarget.is(target),
  );
  const extensions = targets.filter(isWatchExtensionTarget);
  if (!extensions.length) return;
  const watchApps = targets.filter((target) => target.isWatchOSTarget());
  if (watchApps.length !== 1)
    throw new Error(
      `Expected one Watch app to embed ${extensions
        .map((target) => target.props.name)
        .join(", ")}; found ${watchApps.length}.`,
    );
  const [watchApp] = watchApps;
  const phoneApp = project.rootObject.getMainAppTarget("ios");
  const embed =
    watchApp.props.buildPhases.find(
      (phase) =>
        PBXCopyFilesBuildPhase.is(phase) &&
        phase.props.name === WATCH_EMBED_PHASE,
    ) ??
    watchApp.createBuildPhase(PBXCopyFilesBuildPhase, {
      name: WATCH_EMBED_PHASE,
      dstSubfolderSpec: 13,
      dstPath: "",
      files: [],
    });
  for (const extension of extensions) {
    const product = extension.props.productReference;
    for (const phase of phoneApp.props.buildPhases) {
      if (!PBXCopyFilesBuildPhase.is(phase)) continue;
      for (const file of phase.props.files.filter(
        (file) => file.props.fileRef?.uuid === product.uuid,
      )) {
        phase.props.files.splice(phase.props.files.indexOf(file), 1);
        if (embed.getBuildFile(product)) file.removeFromProject();
        else embed.props.files.push(file);
      }
    }
    if (!embed.getBuildFile(product)) {
      embed.props.files.push(
        PBXBuildFile.create(project, {
          fileRef: product,
          settings: { ATTRIBUTES: ["RemoveHeadersOnCopy"] },
        }),
      );
    }
    phoneApp.getDependencyForTarget(extension)?.removeFromProject();
    watchApp.addDependency(extension);
  }
}

function patchAndroidProvider(source) {
  const generated = 'ExpoWidgetsAppWidgetProvider("ConPawsWidget")';
  const replacement = "ConPawsExpoWidgetProvider()";
  if (source.includes(replacement)) return source;
  if (!source.includes(generated))
    throw new Error(
      "expo-widgets provider changed; review the ConPaws boundary bridge.",
    );
  return source
    .replace(
      "import expo.modules.widgets.ExpoWidgetsAppWidgetProvider",
      "import expo.modules.conpawswidgets.ConPawsExpoWidgetProvider",
    )
    .replace(generated, replacement);
}

function patchAndroidWidgetInfo(source) {
  return source
    .replace(
      'android:updatePeriodMillis="0"',
      'android:updatePeriodMillis="1800000"',
    )
    .replace(/\s+android:minResizeHeight="[^"]*"/g, "")
    .replace(
      "<appwidget-provider ",
      '<appwidget-provider android:minResizeHeight="220dp" ',
    );
}

function patchAndroidBuildGradle(source) {
  const marker = "// ConPaws Expo Widgets layout source inputs";
  if (source.includes(marker)) return source;
  return `${source.trimEnd()}\n\n${marker}
gradle.projectsEvaluated {
    project(':expo-widgets').tasks.named('generateExpoWidgetsLayoutRegistry').configure {
        inputs.files(fileTree(new File(rootDir, '../src/widgets')) {
            include '**/*'
        })
    }
}
`;
}

// A widget pinned from the retired Swift target stores that target's intent
// identity. Without it WidgetKit cannot build a timeline for the new type, and
// the pinned widget stays frozen on its last picture until it is re-added.
const LEGACY_WIDGET_IDENTITIES = [
  [
    "struct ConPawsWidgetConfigurationAppIntent: WidgetConfigurationIntent {",
    "ConPawsWidgetIntent",
  ],
  [
    "enum ConPawsWidgetModeEnum: String, CaseIterable, AppEnum {",
    "ConPawsWidgetMode",
  ],
];

function patchWidgetIntentIdentity(source) {
  let patched = source;
  for (const [declaration, identifier] of LEGACY_WIDGET_IDENTITIES) {
    const identity = `  static let persistentIdentifier = "${identifier}"`;
    if (patched.includes(identity)) continue;
    if (!patched.includes(declaration))
      throw new Error(
        "expo-widgets intent source changed; review the pinned widget identity.",
      );
    patched = patched.replace(declaration, `${declaration}\n${identity}`);
  }
  return patched;
}

// Files the widget extension bundles from src/widgets. Each is copied into the
// generated target folder on every prebuild and attached to its resources.
const WIDGET_RESOURCES = ["PrivacyInfo.xcprivacy", "WidgetAssets.xcassets"];

function addWidgetResource(project, filename) {
  const targetUuid = project.findTargetKey("ExpoWidgetsTarget");
  if (!targetUuid) throw new Error("ExpoWidgetsTarget was not generated.");
  const target = project.pbxNativeTargetSection()[targetUuid];
  let phases = project.hash.project.objects.PBXResourcesBuildPhase ?? {};
  if (!target.buildPhases.some((phase) => phases[phase.value])) {
    project.addBuildPhase(
      [],
      "PBXResourcesBuildPhase",
      "Resources",
      targetUuid,
    );
  }
  IOSConfig.XcodeUtils.addResourceFileToGroup({
    project,
    filepath: filename,
    groupName: "ExpoWidgetsTarget",
    isBuildFile: true,
    targetUuid,
  });
  // Pods can add a second ExpoWidgetsTarget group for ExpoModulesProvider.
  // Only the extension's own group points to the widget directory.
  const groupId = project.findPBXGroupKey({ path: "ExpoWidgetsTarget" });
  const fileRef = project
    .getPBXGroupByKey(groupId)
    ?.children.find((child) => child.comment === filename)?.value;
  if (!fileRef)
    throw new Error(`Missing ExpoWidgetsTarget/${filename} in Xcode project.`);
  const buildFiles = project.pbxBuildFileSection();
  const buildFileId = Object.keys(buildFiles).find(
    (key) => buildFiles[key]?.fileRef === fileRef,
  );
  // Repair a prior attachment through Expo's fallback to the app's resources
  // phase. Keep the main app's own privacy manifest and assets intact.
  phases = project.hash.project.objects.PBXResourcesBuildPhase;
  for (const [key, phase] of Object.entries(phases)) {
    if (key.endsWith("_comment")) continue;
    phase.files = phase.files.filter(
      (file) => buildFiles[file.value]?.fileRef !== fileRef,
    );
  }
  const resources = target.buildPhases.find((phase) => phases[phase.value]);
  phases[resources.value].files.push({
    value: buildFileId,
    comment: `${filename} in Resources`,
  });
}

function syncWidgetBuildSettings(project, config) {
  const target = project.pbxTargetByName("ExpoWidgetsTarget");
  for (const [
    ,
    configuration,
  ] of IOSConfig.XcodeUtils.getBuildConfigurationsForListId(
    project,
    target.buildConfigurationList,
  )) {
    Object.assign(configuration.buildSettings, {
      PRODUCT_BUNDLE_IDENTIFIER: `"${config.ios.bundleIdentifier}.widgets"`,
      CURRENT_PROJECT_VERSION: `"${config.ios.buildNumber}"`,
      MARKETING_VERSION: `"${config.ios.version ?? config.version}"`,
      // Match the existing widget's AppIntent minimum; Expo defaults to 16.4.
      IPHONEOS_DEPLOYMENT_TARGET: "17.0",
      // Expo names the extension after its target, so Settings and the Live
      // Activities list showed "ExpoWidgetsTarget" instead of the app name.
      INFOPLIST_KEY_CFBundleDisplayName: '"ConPaws"',
    });
  }
}

// Registered before expo-widgets: Expo mods run in reverse registration order.
module.exports = function withConPawsWidgets(config) {
  config = withDangerousMod(config, [
    "ios",
    async (config) => {
      const projectPath = IOSConfig.Paths.getPBXProjectPath(
        config.modRequest.projectRoot,
      );
      const project = XcodeProject.open(projectPath);
      removeLegacyWidgetTarget(project, config.ios.bundleIdentifier);
      fs.writeFileSync(projectPath, build(project.toJSON()));
      for (const filename of WIDGET_RESOURCES) {
        const target = path.join(
          config.modRequest.platformProjectRoot,
          "ExpoWidgetsTarget",
          filename,
        );
        // Replace, never merge: an asset removed from src/widgets must not
        // linger in the generated catalog.
        fs.rmSync(target, { recursive: true, force: true });
        fs.cpSync(
          path.join(config.modRequest.projectRoot, "src/widgets", filename),
          target,
          { recursive: true },
        );
      }
      const widgetSource = path.join(
        config.modRequest.platformProjectRoot,
        "ExpoWidgetsTarget/ConPawsWidget.swift",
      );
      fs.writeFileSync(
        widgetSource,
        patchWidgetIntentIdentity(fs.readFileSync(widgetSource, "utf8")),
      );
      return config;
    },
  ]);
  config = withXcodeProject(config, (config) => {
    for (const filename of WIDGET_RESOURCES)
      addWidgetResource(config.modResults, filename);
    // expo-widgets keeps an existing target's build settings on incremental
    // prebuilds. Keep variant identity and reserved store numbers in sync.
    syncWidgetBuildSettings(config.modResults, config);
    return config;
  });
  // Finalized mods run after every generator, including apple-targets, has
  // written the project, so this sees the Watch targets on a fresh prebuild.
  config = withFinalizedMod(config, [
    "ios",
    async (config) => {
      const projectPath = IOSConfig.Paths.getPBXProjectPath(
        config.modRequest.projectRoot,
      );
      const contents = fs.readFileSync(projectPath, "utf8");
      const project = XcodeProject.open(projectPath);
      embedWatchExtensionsInWatchApp(project);
      const repaired = build(project.toJSON());
      if (repaired !== contents) fs.writeFileSync(projectPath, repaired);
      return config;
    },
  ]);
  config = withDangerousMod(config, [
    "android",
    async (config) => {
      const packageName = config.android.package;
      const androidRoot = config.modRequest.platformProjectRoot;
      const provider = path.join(
        androidRoot,
        "app/src/main/java",
        ...packageName.split("."),
        "ConPawsWidgetProvider.kt",
      );
      fs.writeFileSync(
        provider,
        patchAndroidProvider(fs.readFileSync(provider, "utf8")),
      );
      const widgetInfo = path.join(
        androidRoot,
        "app/src/main/res/xml/con_paws_widget_info.xml",
      );
      fs.writeFileSync(
        widgetInfo,
        patchAndroidWidgetInfo(fs.readFileSync(widgetInfo, "utf8")),
      );
      return config;
    },
  ]);
  config = withProjectBuildGradle(config, (config) => {
    if (config.modResults.language !== "groovy") {
      throw new Error(
        "Review the ConPaws widget source inputs for Kotlin Gradle.",
      );
    }
    config.modResults.contents = patchAndroidBuildGradle(
      config.modResults.contents,
    );
    return config;
  });
  return withAndroidManifest(config, (config) => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(
      config.modResults,
    );
    const receiver = application.receiver?.find(
      (entry) => entry.$["android:name"] === ".ConPawsWidgetProvider",
    );
    if (!receiver) throw new Error("ConPawsWidgetProvider was not generated.");
    receiver.$["android:exported"] = "false";
    return config;
  });
};

module.exports.removeLegacyWidgetTarget = removeLegacyWidgetTarget;
module.exports.embedWatchExtensionsInWatchApp = embedWatchExtensionsInWatchApp;
module.exports.patchAndroidProvider = patchAndroidProvider;
module.exports.patchAndroidWidgetInfo = patchAndroidWidgetInfo;
module.exports.patchAndroidBuildGradle = patchAndroidBuildGradle;
module.exports.patchWidgetIntentIdentity = patchWidgetIntentIdentity;
module.exports.addWidgetResource = addWidgetResource;
module.exports.WIDGET_RESOURCES = WIDGET_RESOURCES;
module.exports.syncWidgetBuildSettings = syncWidgetBuildSettings;
