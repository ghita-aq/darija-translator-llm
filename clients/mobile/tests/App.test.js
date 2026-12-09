import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

jest.mock("react-native-safe-area-context", () => {
  const React = require("react");
  const { View } = require("react-native");
  return {
    SafeAreaProvider: ({ children }) => React.createElement(View, null, children),
    SafeAreaView: ({ children, ...props }) => React.createElement(View, props, children)
  };
});

jest.mock("expo-audio", () => ({
  AudioModule: { requestRecordingPermissionsAsync: jest.fn() },
  RecordingPresets: { HIGH_QUALITY: {} },
  setAudioModeAsync: jest.fn(),
  useAudioPlayer: jest.fn(),
  useAudioRecorder: jest.fn()
}));
jest.mock("expo-file-system/legacy", () => ({
  cacheDirectory: "file:///cache/",
  EncodingType: { Base64: "base64" },
  deleteAsync: jest.fn(),
  readAsStringAsync: jest.fn(),
  writeAsStringAsync: jest.fn()
}));
jest.mock("expo-speech", () => ({
  speak: jest.fn(),
  stop: jest.fn()
}));
jest.mock("@expo/vector-icons", () => ({
  Ionicons: () => null
}));

import { AudioModule, setAudioModeAsync, useAudioPlayer, useAudioRecorder } from "expo-audio";
import * as FileSystem from "expo-file-system/legacy";
import * as Speech from "expo-speech";
import App from "../App";

const mockAudioRecorder = {
  prepareToRecordAsync: jest.fn(),
  record: jest.fn(),
  stop: jest.fn(),
  uri: "file:///recording.m4a"
};
const mockSpeechPlayer = {
  addListener: jest.fn(() => ({ remove: jest.fn() })),
  pause: jest.fn(),
  play: jest.fn(),
  replace: jest.fn()
};

describe("Darija Translator mobile screen", () => {
  beforeEach(() => {
    global.fetch = jest.fn();
    AudioModule.requestRecordingPermissionsAsync.mockReset();
    AudioModule.requestRecordingPermissionsAsync.mockResolvedValue({ granted: true });
    setAudioModeAsync.mockReset();
    setAudioModeAsync.mockResolvedValue(undefined);
    useAudioPlayer.mockReturnValue(mockSpeechPlayer);
    useAudioRecorder.mockReturnValue(mockAudioRecorder);
    mockSpeechPlayer.addListener.mockClear();
    mockSpeechPlayer.pause.mockReset();
    mockSpeechPlayer.play.mockReset();
    mockSpeechPlayer.replace.mockReset();
    mockAudioRecorder.prepareToRecordAsync.mockReset();
    mockAudioRecorder.record.mockReset();
    mockAudioRecorder.stop.mockReset();
    FileSystem.deleteAsync.mockReset();
    FileSystem.deleteAsync.mockResolvedValue(undefined);
    FileSystem.readAsStringAsync.mockReset();
    FileSystem.writeAsStringAsync.mockReset();
    FileSystem.writeAsStringAsync.mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  async function fillRequiredFields(text = "Good morning") {
    await fireEvent.changeText(screen.getByLabelText("API username"), "api-user");
    await fireEvent.changeText(screen.getByLabelText("API password"), "api-password");
    await fireEvent.changeText(screen.getByLabelText("Text to translate"), text);
  }

  test("sends Basic-auth JSON and displays a successful translation", async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ translation: "صباح الخير" })
    });
    await render(<App />);
    await fillRequiredFields();

    await fireEvent.press(screen.getByText("Translate to Darija"));

    await waitFor(() => expect(screen.getByLabelText("Darija translation").props.children).toBe("صباح الخير"));
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toBe("http://10.0.2.2:8080/darija-translator-api/api/translate");
    expect(options.method).toBe("POST");
    expect(options.headers.Authorization).toBe("Basic YXBpLXVzZXI6YXBpLXBhc3N3b3Jk");
    expect(options.body).toBe(JSON.stringify({ text: "Good morning" }));
  });

  test("plays generated Darija speech from the authenticated API and allows playback to stop", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ translation: "صباح الخير" })
    }).mockResolvedValueOnce({
      ok: true,
      status: 200,
      arrayBuffer: async () => new Uint8Array([82, 73, 70, 70]).buffer
    });
    await render(<App />);
    await fillRequiredFields();
    await fireEvent.press(screen.getByText("Translate to Darija"));
    await waitFor(() => expect(screen.getByLabelText("Darija translation").props.children).toBe("صباح الخير"));

    await fireEvent.press(screen.getByLabelText("Read translation aloud"));

    await waitFor(() => expect(mockSpeechPlayer.play).toHaveBeenCalled());
    expect(global.fetch.mock.calls[1][0]).toBe("http://10.0.2.2:8080/darija-translator-api/api/translate/speech");
    expect(global.fetch.mock.calls[1][1].headers.Authorization).toBe("Basic YXBpLXVzZXI6YXBpLXBhc3N3b3Jk");
    expect(global.fetch.mock.calls[1][1].body).toBe(JSON.stringify({ text: "صباح الخير" }));
    expect(FileSystem.writeAsStringAsync).toHaveBeenCalledWith(
      expect.stringMatching(/^file:\/\/\/cache\/darija-speech-\d+\.wav$/),
      "UklGRg==",
      { encoding: FileSystem.EncodingType.Base64 }
    );
    expect(mockSpeechPlayer.replace).toHaveBeenCalledWith({ uri: expect.stringMatching(/^file:\/\/\/cache\/darija-speech-\d+\.wav$/) });
    await fireEvent.press(screen.getByLabelText("Stop reading translation"));
    expect(mockSpeechPlayer.pause).toHaveBeenCalled();
  });

  test("falls back to the device voice when generated speech is unavailable", async () => {
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ translation: "صباح الخير" })
    }).mockResolvedValueOnce({
      ok: false,
      status: 502,
      json: async () => ({ message: "The speech provider is unavailable." })
    });
    await render(<App />);
    await fillRequiredFields();
    await fireEvent.press(screen.getByText("Translate to Darija"));
    await waitFor(() => expect(screen.getByLabelText("Darija translation").props.children).toBe("صباح الخير"));

    await fireEvent.press(screen.getByLabelText("Read translation aloud"));

    await waitFor(() => expect(Speech.speak).toHaveBeenCalledWith("صباح الخير", expect.objectContaining({ language: "ar-MA" })));
    expect(screen.getByText("Using your device's voice because Darija audio is unavailable.")).toBeTruthy();
  });

  test("announces status updates without the unsupported status role", async () => {
    await render(<App />);
    await fireEvent.changeText(screen.getByLabelText("API username"), "api-user");
    await fireEvent.changeText(screen.getByLabelText("API password"), "api-password");

    await fireEvent.press(screen.getByLabelText("Record voice"));

    const status = screen.getByText("Recording… tap stop when you’re finished.");
    expect(status.props.accessibilityRole).not.toBe("status");
    expect(status.props.accessibilityLiveRegion).toBe("polite");
  });

  test("transcribes microphone audio into the editor before translating", async () => {
    FileSystem.readAsStringAsync.mockResolvedValue("YXVkaW8=");
    global.fetch.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ transcription: "Good morning" })
    }).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ translation: "صباح الخير" })
    });
    await render(<App />);
    await fireEvent.changeText(screen.getByLabelText("API username"), "api-user");
    await fireEvent.changeText(screen.getByLabelText("API password"), "api-password");

    await fireEvent.press(screen.getByLabelText("Record voice"));
    expect(AudioModule.requestRecordingPermissionsAsync).toHaveBeenCalled();
    expect(mockAudioRecorder.prepareToRecordAsync).toHaveBeenCalled();
    expect(mockAudioRecorder.record).toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText("Stop recording"));

    await waitFor(() => expect(screen.getByLabelText("Text to translate").props.value).toBe("Good morning"));
    expect(screen.queryByLabelText("Darija translation")).toBeNull();
    expect(mockAudioRecorder.stop).toHaveBeenCalled();
    expect(FileSystem.readAsStringAsync).toHaveBeenCalledWith("file:///recording.m4a", {
      encoding: FileSystem.EncodingType.Base64
    });
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith("file:///recording.m4a", { idempotent: true });
    const [url, options] = global.fetch.mock.calls[0];
    expect(url).toBe("http://10.0.2.2:8080/darija-translator-api/api/translate/audio/transcription");
    expect(options.headers.Authorization).toBe("Basic YXBpLXVzZXI6YXBpLXBhc3N3b3Jk");
    expect(options.body).toBe(JSON.stringify({ audioBase64: "YXVkaW8=", mimeType: "audio/mp4" }));

    await fireEvent.press(screen.getByText("Translate to Darija"));

    await waitFor(() => expect(screen.getByLabelText("Darija translation").props.children).toBe("صباح الخير"));
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(global.fetch.mock.calls[1][0]).toBe("http://10.0.2.2:8080/darija-translator-api/api/translate");
    expect(global.fetch.mock.calls[1][1].body).toBe(JSON.stringify({ text: "Good morning" }));
  });

  test("falls back to the combined audio route when transcription is unavailable", async () => {
    FileSystem.readAsStringAsync.mockResolvedValue("YXVkaW8=");
    global.fetch.mockResolvedValueOnce({
      ok: false,
      status: 404,
      json: async () => ({})
    }).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ transcription: "Good morning", translation: "صباح الخير" })
    });
    await render(<App />);
    await fireEvent.changeText(screen.getByLabelText("API username"), "api-user");
    await fireEvent.changeText(screen.getByLabelText("API password"), "api-password");

    await fireEvent.press(screen.getByLabelText("Record voice"));
    await fireEvent.press(screen.getByLabelText("Stop recording"));

    await waitFor(() => expect(screen.getByLabelText("Text to translate").props.value).toBe("Good morning"));
    expect(global.fetch.mock.calls.map(([url]) => url)).toEqual([
      "http://10.0.2.2:8080/darija-translator-api/api/translate/audio/transcription",
      "http://10.0.2.2:8080/darija-translator-api/api/translate/audio"
    ]);
  });

  test("does not start recording when microphone permission is denied", async () => {
    AudioModule.requestRecordingPermissionsAsync.mockResolvedValue({ granted: false });
    await render(<App />);
    await fireEvent.changeText(screen.getByLabelText("API username"), "api-user");
    await fireEvent.changeText(screen.getByLabelText("API password"), "api-password");

    await fireEvent.press(screen.getByLabelText("Record voice"));

    expect(screen.getByText("Microphone permission was denied. Allow microphone access and try again.")).toBeTruthy();
    expect(mockAudioRecorder.record).not.toHaveBeenCalled();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test("rejects blank input without making an API request", async () => {
    await render(<App />);

    await fireEvent.press(screen.getByText("Translate to Darija"));

    expect(screen.getByText("Enter some text to translate.")).toBeTruthy();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  test("shows API authentication errors", async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      status: 401,
      json: async () => ({})
    });
    await render(<App />);
    await fillRequiredFields();

    await fireEvent.press(screen.getByText("Translate to Darija"));

    await waitFor(() => expect(screen.getByText("Translation request failed (HTTP 401).")).toBeTruthy());
  });

  test("shows safe provider errors from the API contract", async () => {
    global.fetch.mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => ({ code: "TRANSLATION_UNAVAILABLE", message: "The translation provider is unavailable." })
    });
    await render(<App />);
    await fillRequiredFields();

    await fireEvent.press(screen.getByText("Translate to Darija"));

    await waitFor(() => expect(screen.getByText("The translation provider is unavailable.")).toBeTruthy());
  });

  test("allows private LAN HTTP endpoints during development", async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ translation: "صباح الخير" })
    });
    await render(<App />);
    await fireEvent.changeText(screen.getByLabelText("API endpoint"), "http://192.168.11.236:8080/darija-translator-api/api/translate");
    expect(screen.getByText("This private-LAN HTTP connection is not encrypted. Use only on a trusted network; use HTTPS in production.")).toBeTruthy();
    await fillRequiredFields();

    await fireEvent.press(screen.getByText("Translate to Darija"));

    await waitFor(() => expect(screen.getByLabelText("Darija translation").props.children).toBe("صباح الخير"));
    expect(global.fetch.mock.calls[0][0]).toBe("http://192.168.11.236:8080/darija-translator-api/api/translate");
  });

  test("requires HTTPS for remote API endpoints", async () => {
    await render(<App />);
    await fireEvent.changeText(screen.getByLabelText("API endpoint"), "http://api.example.com/api/translate");
    await fillRequiredFields();

    await fireEvent.press(screen.getByText("Translate to Darija"));

    await waitFor(() => expect(screen.getByText("Use HTTPS for API servers outside this device.")).toBeTruthy());
    expect(global.fetch).not.toHaveBeenCalled();
  });
});