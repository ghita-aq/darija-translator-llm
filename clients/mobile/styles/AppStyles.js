import { StyleSheet } from "react-native";

// React Native uses JavaScript StyleSheet rules instead of browser CSS.
const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#f3f6fb"
  },
  flex: {
    flex: 1
  },
  content: {
    gap: 14,
    padding: 16,
    paddingBottom: 36
  },
  hero: {
    borderRadius: 22,
    backgroundColor: "#173b6c",
    padding: 22,
    shadowColor: "#173b6c",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 16,
    elevation: 5
  },
  eyebrow: {
    color: "#d8e5fb",
    fontSize: 12,
    letterSpacing: 1.4,
    textTransform: "uppercase"
  },
  title: {
    marginTop: 6,
    color: "#ffffff",
    fontSize: 26,
    fontWeight: "700"
  },
  subtitle: {
    marginTop: 8,
    color: "#e5edfc",
    fontSize: 14
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#e3e8f1",
    backgroundColor: "#ffffff",
    padding: 18,
    shadowColor: "#1d3654",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.07,
    shadowRadius: 10,
    elevation: 2
  },
  sectionTitle: {
    marginBottom: 10,
    color: "#173b6c",
    fontSize: 17,
    fontWeight: "700"
  },
  label: {
    marginBottom: 6,
    color: "#394760",
    fontSize: 13,
    fontWeight: "600"
  },
  input: {
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#cbd3e1",
    borderRadius: 12,
    backgroundColor: "#fbfcff",
    color: "#172033",
    paddingHorizontal: 12,
    paddingVertical: 11,
    fontSize: 15
  },
  textArea: {
    minHeight: 132,
    marginBottom: 8,
    paddingRight: 62,
    lineHeight: 22
  },
  textAreaContainer: {
    position: "relative"
  },
  micButton: {
    position: "absolute",
    right: 10,
    bottom: 16,
    width: 46,
    height: 46,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 23,
    backgroundColor: "#2456a6",
    elevation: 3
  },
  micButtonRecording: {
    backgroundColor: "#a4262c"
  },
  helperText: {
    marginTop: 2,
    marginBottom: 12,
    color: "#65738a",
    fontSize: 12,
    lineHeight: 18
  },
  status: {
    marginTop: 12,
    borderRadius: 10,
    backgroundColor: "#eef4ff",
    color: "#3d4c67",
    padding: 10,
    fontSize: 13,
    lineHeight: 18
  },
  statusRecording: {
    backgroundColor: "#fff1f1",
    color: "#8b1e25"
  },
  button: {
    minHeight: 52,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    backgroundColor: "#2456a6",
    paddingHorizontal: 14
  },
  buttonPressed: {
    backgroundColor: "#183f80"
  },
  buttonDisabled: {
    opacity: 0.7
  },
  buttonText: {
    color: "#ffffff",
    fontSize: 15,
    fontWeight: "700"
  },
  secondaryButton: {
    backgroundColor: "#47617f"
  },
  recordingButton: {
    backgroundColor: "#a4262c"
  },
  audioHint: {
    marginTop: 10,
    color: "#526079",
    fontSize: 13
  },
  selectedAudio: {
    color: "#526173",
    marginTop: 10
  },
  error: {
    marginTop: 10,
    borderRadius: 10,
    backgroundColor: "#fff0f0",
    color: "#8b1e25",
    padding: 12
  },
  securityWarning: {
    marginBottom: 12,
    borderRadius: 10,
    backgroundColor: "#fff7e6",
    color: "#795400",
    padding: 10,
    fontSize: 12,
    lineHeight: 18
  },
  result: {
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#bee1cf",
    backgroundColor: "#effaf5",
    padding: 18
  },
  resultHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between"
  },
  speakerButton: {
    width: 42,
    height: 42,
    marginBottom: 8,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 21,
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#d3e4dc"
  },
  speakerButtonPressed: {
    backgroundColor: "#e4f2eb"
  },
  speakerButtonActive: {
    backgroundColor: "#dff3e8"
  },
  translation: {
    color: "#142a24",
    fontSize: 20,
    lineHeight: 32,
    textAlign: "right",
    writingDirection: "rtl"
  }
});

export default styles;