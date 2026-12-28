/**
 * Node knows methods that Hermes, the JavaScript engine in the app, lacks.
 * Without them, the tests fail where the app would. Compare with Hermes'
 * PredefinedStrings.def for the version in React Native after an upgrade.
 */
Reflect.deleteProperty(Array.prototype, "toSorted");
Reflect.deleteProperty(Array, "fromAsync");
