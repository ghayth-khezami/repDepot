"""WebSocket protocol. Text frames carry one JSON message; binary frames carry 16 kHz mono PCM16 audio
between ``utterance.start`` and ``utterance.end``.

Client → server
    auth            {token}                      first message (within 5 s), again whenever the JWT is refreshed
    utterance.start {mode: "wake" | "command"}   then binary audio frames
    utterance.end   {}                           decode what was sent
    utterance.cancel{}                           drop it
    text            {text}                       typed command (same brain as speech)
    choice          {value}                      card buttons: "confirm" | "cancel" | an option id
    field           {name, value}                a field corrected on the card
    reset           {}                           forget the current draft
    ping            {}

Server → client
    ready      {user, speech}                    authenticated; ``speech`` = the STT model is loaded
    wake       {}                                "repDepot" heard: open the assistant
    wake.miss  {}                                that short clip was not the wake word
    transcript {text}                            what was understood from the audio
    busy       {stage: "transcribing" | "thinking"}
    reply      {text, lang, state, card, options, navigate, refresh, expect}
    error      {code, message}
    pong       {}
"""

from __future__ import annotations

from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter


class _Msg(BaseModel):
    model_config = ConfigDict(extra="ignore", frozen=True)


class Auth(_Msg):
    type: Literal["auth"]
    token: str = Field(min_length=10, max_length=4096)


class UtteranceStart(_Msg):
    type: Literal["utterance.start"]
    mode: Literal["wake", "command"] = "command"


class UtteranceEnd(_Msg):
    type: Literal["utterance.end"]


class UtteranceCancel(_Msg):
    type: Literal["utterance.cancel"]


class Text(_Msg):
    type: Literal["text"]
    text: str = Field(min_length=1, max_length=500)


class Choice(_Msg):
    type: Literal["choice"]
    value: str = Field(min_length=1, max_length=100)


class FieldEdit(_Msg):
    type: Literal["field"]
    name: str = Field(min_length=1, max_length=40)
    value: str = Field(max_length=300)


class Reset(_Msg):
    type: Literal["reset"]


class Ping(_Msg):
    type: Literal["ping"]


ClientMessage = Annotated[
    Auth | UtteranceStart | UtteranceEnd | UtteranceCancel | Text | Choice | FieldEdit | Reset | Ping,
    Field(discriminator="type"),
]
client_message: TypeAdapter[ClientMessage] = TypeAdapter(ClientMessage)

# Close codes (4000–4999 are free for applications).
CLOSE_POLICY = 1008  # bad origin
CLOSE_AUTH_TIMEOUT = 4001
CLOSE_UNAUTHORIZED = 4003
CLOSE_IDLE = 4008
CLOSE_TOO_MANY = 4029
