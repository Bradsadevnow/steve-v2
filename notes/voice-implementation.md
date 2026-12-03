# Steve's local voice

Steve uses Unsloth's loaded `audio-cpp/audio.cpp-gguf/Kokoro-82M-GGUF` model with preset voice `af_heart` at `1.15` speed, co-resident with `gemma-4-E4B-it-GGUF`. If the audio model isn't loaded after an Unsloth restart, open its Audio model picker and load `Kokoro-82M-GGUF` alongside Gemma.

Open `/stage` and choose **Enable Steve audio**. Chrome needs that click for playback. The most recently enabled stage is the only one that speaks. Hover over **Mute Steve** at the top right to stop playback. After a page reload or server reconnect, enable audio again.

Steve hands committed dialogue to Kokoro (`POST /v1/audio/speech` with `response_format: 'wav'`) after the normal chat turn. Only the spoken response is sent to the local audio endpoint. Speech generation does not hold up the chat response, and the text response continues to display in both the chat UI and stage captions/overlay. Audio is buffered in memory for a short time. The stage uses the waveform loudness to move the avatar's mouth. This is basic lip motion rather than phoneme animation.
