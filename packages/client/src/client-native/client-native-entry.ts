import "../client-global-error-guard/client-global-error-guard.js";
import "./client-native-style.css";
import { installNativeShell } from "./client-native-shell.js";
import { checkForNativeUpdate } from "../client-native-update/client-native-update.js";

installNativeShell();
void import("../main.js");
void checkForNativeUpdate();
