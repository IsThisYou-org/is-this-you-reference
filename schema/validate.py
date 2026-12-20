#!/usr/bin/env python3
"""Check every schema against the 2020-12 metaschema, then run the examples.

Usage: python3 validate.py   (needs: pip install jsonschema)
Paths are relative to this file, so it works from the repo root or from schema/.
"""
import copy
import glob
import json
import os
import sys

from jsonschema import Draft202012Validator
from jsonschema.exceptions import SchemaError
from referencing import Registry, Resource

HERE = os.path.dirname(os.path.abspath(__file__))
FAILS = 0

# Unpadded standard base64 of raw r||s (alphabet A-Za-z0-9+/).
# ES256 is 64 bytes, 86 characters. ES384 is 96 bytes, 128 characters.
SIG_ES256 = "A" * 86
SIG_ES384 = "A" * 128


def load_json(path):
    with open(path, encoding="utf-8") as handle:
        return json.load(handle)


def validator(name):
    return Draft202012Validator(SCHEMAS[name], registry=REGISTRY)


def example(name):
    return load_json(os.path.join(HERE, "examples", name))


def check(label, schema, doc, ok):
    global FAILS
    compiled = validator(schema) if isinstance(schema, str) else Draft202012Validator(schema, registry=REGISTRY)
    errs = sorted(compiled.iter_errors(doc), key=str)
    good = (not errs) == ok
    if not good:
        FAILS += 1
    status = "PASS" if good else "FAIL"
    kind = "valid  " if ok else "invalid"
    detail = ""
    if not good and errs:
        detail = "-> " + errs[0].message[:150]
    print(status, kind, label, detail)


def mutate(name, fn):
    doc = copy.deepcopy(example(name))
    fn(doc)
    return doc


def with_reqid(name):
    return mutate(name, lambda doc: doc.update(reqid="8nf46xv3-wvqwolro-56s94jbp-3epofygv"))


def until_without_cert_list(doc):
    doc["payload"].pop("cert", None)
    doc["payload"].pop("permit", None)


def until_with_empty_cert_list(doc):
    doc["payload"]["cert"] = []
    doc["payload"].pop("permit", None)


def omitted_alg_es384_sig(doc):
    doc.pop("alg", None)
    doc["sig"] = SIG_ES384


def omitted_alg_es256_sig(doc):
    doc.pop("alg", None)
    doc["sig"] = SIG_ES256


def attestation_es256_around_es384(doc):
    doc["alg"] = "ES256"
    doc["sig"] = SIG_ES256
    doc["payload"]["cert"]["alg"] = "ES384"
    doc["payload"]["cert"]["sig"] = SIG_ES384


def attestation_es384_around_es256(doc):
    doc["alg"] = "ES384"
    doc["sig"] = SIG_ES384
    doc["payload"]["cert"]["alg"] = "ES256"
    doc["payload"]["cert"]["sig"] = SIG_ES256


def nested_cert_length_mismatch(doc):
    doc["payload"]["cert"]["alg"] = "ES384"
    doc["payload"]["cert"]["sig"] = SIG_ES256


def es256_standard_alphabet(doc):
    doc["alg"] = "ES256"
    doc["sig"] = "+/" + ("A" * 84)


def es256_base64url_alphabet(doc):
    doc["alg"] = "ES256"
    doc["sig"] = "-_" + ("A" * 84)


def challenge(payload):
    return {
        "pubkey": "dnrhrpr7-kbqkcpr7-eng1pffx-7atwre7z.iss1",
        "issuer": "example.com",
        "start": 1700000000,
        "expiry": 1700003600,
        "payload": payload,
        "alg": "ES256",
        "sig": SIG_ES256,
    }


def ref(name):
    return {"$ref": "common.schema.json#/$defs/" + name}


SCHEMAS = {os.path.basename(path): load_json(path) for path in sorted(glob.glob(os.path.join(HERE, "*.schema.json")))}
REGISTRY = Registry().with_resources([(name, Resource.from_contents(schema)) for name, schema in SCHEMAS.items()])

for schema_name, schema in SCHEMAS.items():
    try:
        Draft202012Validator.check_schema(schema)
        print("schema ok   ", schema_name)
    except SchemaError as exc:
        FAILS += 1
        print("SCHEMA BAD  ", schema_name, exc)

POSITIVE = [
    ("cert-request.age.json", "cert-request"),
    ("cert-request.no-cert.json", "cert-request"),
    ("certificate.issuer-openapi.json", "certificate"),
    ("refresh-request.json", "refresh-request"),
    ("certificate.design-doc.json", "certificate"),
    ("attestation.design-doc.json", "attestation"),
    ("info-request.design-doc.json", "info-request"),
    ("info-response.design-doc.json", "info-response"),
    ("ack-request.json", "ack-request"),
    ("revoke-request.json", "revoke-request"),
]
SIGNED_TYPES = (
    "certificate",
    "attestation",
    "info-request",
    "info-response",
    "ack-request",
    "revoke-request",
    "refresh-request",
)
for filename, type_name in POSITIVE:
    check(filename + " as " + type_name, type_name + ".schema.json", example(filename), True)
    if type_name in SIGNED_TYPES:
        check(filename + " via signed-object-any", "signed-object-any.schema.json", example(filename), True)
        check(filename + " via signed-object envelope", "signed-object.schema.json", example(filename), True)

# TBD placeholders: an object with only the indicator is enough
for type_name, field in (("wallet", "wallet"), ("payme", "payme"), ("transfer", "transfer"), ("browser", "browser")):
    placeholder = {
        "pubkey": "dnrhrpr7-kbqkcpr7-eng1pffx-7atwre7z",
        "issuer": "shop.example",
        "start": 1700000000,
        "expiry": 1700003600,
        "payload": {
            field: {
                "tbd": True
            }
        },
        "alg": "ES256",
        "sig": SIG_ES256,
    }
    check(type_name + " TBD placeholder", type_name + ".schema.json", placeholder, True)
    check(type_name + " via signed-object-any", "signed-object-any.schema.json", placeholder, True)

check(
    "cert-request: payload.reply host",
    "cert-request.schema.json",
    {
        **example("cert-request.age.json"), "payload": {
            **example("cert-request.age.json")["payload"], "reply": "shop.example"
        }
    },
    True,
)
check(
    "cert-request: user field boolean/null/integer/string",
    "cert-request.schema.json",
    {
        **example("cert-request.age.json"),
        "payload": {
            **example("cert-request.age.json")["payload"],
            "flag": True,
            "missing": None,
            "count": 2,
            "ratio": "1.5",
            "nested": {
                "ok": False
            },
        },
    },
    True,
)
check(
    "certificate: color #1A73E8 uppercase",
    "certificate.schema.json",
    {
        **example("certificate.design-doc.json"),
        "payload": {
            **example("certificate.design-doc.json")["payload"], "color": "#1A73E8"
        },
    },
    True,
)
check(
    "info-response: string attribute inside info",
    "info-response.schema.json",
    mutate("info-response.design-doc.json", lambda doc: doc["payload"]["info"].update(age="18")),
    True,
)
check(
    "certificate: alg ES384 is allowed",
    "certificate.schema.json",
    example("certificate.issuer-openapi.json"),
    True,
)
check(
    "certificate: omitted alg means ES256",
    "certificate.schema.json",
    mutate("certificate.design-doc.json", omitted_alg_es256_sig),
    True,
)
check(
    "certificate: ES256 standard base64 alphabet",
    "certificate.schema.json",
    mutate("certificate.design-doc.json", es256_standard_alphabet),
    True,
)
check(
    "attestation: ES256 wrapping an ES384 cert",
    "attestation.schema.json",
    mutate("attestation.design-doc.json", attestation_es256_around_es384),
    True,
)
check(
    "attestation: ES384 wrapping an ES256 cert",
    "attestation.schema.json",
    mutate("attestation.design-doc.json", attestation_es384_around_es256),
    True,
)
check(
    "apiLabel: single label",
    ref("apiLabel"),
    "api",
    True,
)
check(
    "apiLabel: dotted full host",
    ref("apiLabel"),
    "api.example.com",
    True,
)
check(
    "apiLabel: longer dotted host",
    ref("apiLabel"),
    "refresh.api.example.com",
    True,
)
check(
    "apiIssuerInput: https host",
    ref("apiIssuerInput"),
    "https://api.example.com",
    True,
)
check(
    "apiIssuerInput: https single label",
    ref("apiIssuerInput"),
    "https://api",
    True,
)
check(
    "apiIssuerInput: dotted host",
    ref("apiIssuerInput"),
    "api.example.com",
    True,
)
check(
    "certificate: dotted api host",
    "certificate.schema.json",
    mutate("certificate.design-doc.json", lambda doc: doc.update(api="api.example.com")),
    True,
)
check(
    "certificate: payload.reply host",
    "certificate.schema.json",
    mutate("certificate.design-doc.json", lambda doc: doc["payload"].update(reply="shop.example")),
    True,
)
check(
    "cert-challenge: payload.reply host",
    "cert-challenge.schema.json",
    challenge({
        "req": ["login"],
        "reply": "shop.example"
    }),
    True,
)
check(
    "cert-challenge via signed-object-any",
    "signed-object-any.schema.json",
    challenge({
        "req": ["login"],
        "reply": "shop.example"
    }),
    True,
)
check(
    "refresh: lifetime omitted",
    "refresh-request.schema.json",
    mutate("refresh-request.json", lambda doc: doc["payload"].pop("lifetime")),
    True,
)
check(
    "refresh: lifetime omitted via signed-object-any",
    "signed-object-any.schema.json",
    mutate("refresh-request.json", lambda doc: doc["payload"].pop("lifetime")),
    True,
)
check(
    "certificate: permit exact host",
    "certificate.schema.json",
    mutate("certificate.design-doc.json", lambda doc: doc["payload"].update(permit=["example.com"])),
    True,
)
check(
    "certificate: permit dns wildcard",
    "certificate.schema.json",
    mutate("certificate.design-doc.json", lambda doc: doc["payload"].update(permit=["*.example.com"])),
    True,
)
check(
    "certificate: permit deep wildcard base",
    "certificate.schema.json",
    mutate("certificate.design-doc.json", lambda doc: doc["payload"].update(permit=["*.abc.xyz.example.com"])),
    True,
)
check(
    "certificate: permit star, exact, and wildcard",
    "certificate.schema.json",
    mutate("certificate.issuer-openapi.json",
           lambda doc: doc["payload"].update(permit=["*", "example.com", "*.example.com"])),
    True,
)
check(
    "certificate: login permit named host",
    "certificate.schema.json",
    example("certificate.design-doc.json"),
    True,
)
check(
    "certificate: 2fa permit named host",
    "certificate.schema.json",
    mutate("certificate.design-doc.json", lambda doc: doc["payload"].update(cert=["2fa"], permit=["login.example.com"])),
    True,
)
check(
    "cert-request: login permit named host",
    "cert-request.schema.json",
    mutate("cert-request.age.json",
           lambda doc: doc["payload"].update(cert=["login"], permit=["www.example.com"])),
    True,
)
check(
    "unsigned-object: login permit named host",
    "unsigned-object.schema.json",
    example("certificate.design-doc.json"),
    True,
)
check(
    "attestation: login cert with permit and reply",
    "attestation.schema.json",
    example("attestation.design-doc.json"),
    True,
)
check(
    "cert-challenge: login requires reply",
    "cert-challenge.schema.json",
    challenge({
        "req": ["login"],
        "reply": "www.example.com"
    }),
    True,
)
check(
    "certificate: show_on omitted",
    "certificate.schema.json",
    example("certificate.design-doc.json"),
    True,
)
check(
    "certificate: show_on exact and wildcard",
    "certificate.schema.json",
    mutate("certificate.design-doc.json",
           lambda doc: doc["payload"].update(show_on=["www.example.com", "*.example.com"])),
    True,
)
check(
    "cert-request: permit exact and wildcard",
    "cert-request.schema.json",
    mutate("cert-request.age.json", lambda doc: doc["payload"].update(permit=["shop.example", "*.shop.example"])),
    True,
)
check(
    "cert-request: show_on host list",
    "cert-request.schema.json",
    mutate("cert-request.age.json", lambda doc: doc["payload"].update(show_on=["*.shop.example"])),
    True,
)
check(
    "unsigned-object: show_on wildcard",
    "unsigned-object.schema.json",
    mutate("certificate.issuer-openapi.json", lambda doc: doc["payload"].update(show_on=["*.shop.example"])),
    True,
)
for code, message in (
    ("bad_api", "api is not a single label or a full host name"),
    ("bad_reply", "reply must be a full host name with no scheme"),
    ("bad_action", "action must be ack, refresh or revoke"),
):
    check(
        "issuer-error: " + code,
        "issuer-error.schema.json",
        {
            "error": code,
            "message": message
        },
        True,
    )

NEGATIVE = [
    ("cert-request: cert list but no until", "cert-request",
     mutate("cert-request.age.json", lambda doc: doc["payload"].pop("until"))),
    ("cert-request: until without cert list", "cert-request", mutate("cert-request.age.json",
                                                                     until_without_cert_list)),
    ("cert-request: until with empty cert list", "cert-request",
     mutate("cert-request.age.json", until_with_empty_cert_list)),
    ("certificate: until without cert list", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc["payload"].pop("cert"))),
    ("certificate: cert list without until", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc["payload"].pop("until"))),
    ("unsigned-object: until without cert list", "unsigned-object",
     mutate("certificate.issuer-openapi.json", until_without_cert_list)),
    ("unsigned-object: cert list without until", "unsigned-object",
     mutate("certificate.issuer-openapi.json", lambda doc: doc["payload"].pop("until"))),
    ("cert-request: cert list but no domain", "cert-request",
     mutate("cert-request.age.json", lambda doc: doc["payload"].pop("domain"))),
    ("cert-request: cert is a bare string", "cert-request",
     mutate("cert-request.age.json", lambda doc: doc["payload"].update(cert="age_18-20"))),
    ("cert-request: age_19-20 is not a band", "cert-request",
     mutate("cert-request.age.json", lambda doc: doc["payload"].update(cert=["age_19-20"]))),
    ("cert-request: empty cert list with permit", "cert-request",
     mutate("cert-request.no-cert.json", lambda doc: doc["payload"].update(cert=[], permit=["*"]))),
    ("cert-request: payload carries req", "cert-request",
     mutate("cert-request.age.json", lambda doc: doc["payload"].update(req=["age"]))),
    ("cert-request: trailing dot in domain", "cert-request",
     mutate("cert-request.age.json", lambda doc: doc["payload"].update(domain="shop.example."))),
    ("cert-request: unknown top-level field", "cert-request",
     mutate("cert-request.age.json", lambda doc: doc.update(extra=1))),
    ("cert-request: leftover key field", "cert-request",
     mutate("cert-request.age.json", lambda doc: doc.update(key="AAAA"))),
    ("cert-request: alg ES256", "cert-request", mutate("cert-request.age.json", lambda doc: doc.update(alg="ES256"))),
    ("cert-request: alg ES512", "cert-request", mutate("cert-request.age.json", lambda doc: doc.update(alg="ES512"))),
    ("certificate: api with https://", "certificate",
     mutate("certificate.issuer-openapi.json", lambda doc: doc.update(api="https://api.example.com"))),
    ("certificate: api trailing dot", "certificate",
     mutate("certificate.issuer-openapi.json", lambda doc: doc.update(api="api."))),
    ("certificate: absolute pubkey (trailing dot)", "certificate",
     mutate("certificate.issuer-openapi.json", lambda doc: doc.update(pubkey=doc["pubkey"] + ".example.com."))),
    ("certificate: pubkey not 4x8", "certificate",
     mutate("certificate.issuer-openapi.json", lambda doc: doc.update(pubkey="abc.iss1"))),
    ("certificate: ds present", "certificate",
     mutate("certificate.issuer-openapi.json", lambda doc: doc["payload"].update(ds="x"))),
    ("certificate: empty cert list", "certificate",
     mutate("certificate.issuer-openapi.json", lambda doc: doc["payload"].update(cert=[]))),
    ("certificate: no sig", "certificate", mutate("certificate.issuer-openapi.json", lambda doc: doc.pop("sig"))),
    ("certificate: short sig", "certificate",
     mutate("certificate.issuer-openapi.json", lambda doc: doc.update(sig="AAAA"))),
    ("certificate: ES256 alg with ES384 sig", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc.update(sig=SIG_ES384))),
    ("certificate: ES384 alg with ES256 sig", "certificate",
     mutate("certificate.issuer-openapi.json", lambda doc: doc.update(sig=SIG_ES256))),
    ("certificate: omitted alg with ES384 sig", "certificate",
     mutate("certificate.design-doc.json", omitted_alg_es384_sig)),
    ("certificate: alg ES512", "certificate", mutate("certificate.design-doc.json",
                                                     lambda doc: doc.update(alg="ES512"))),
    ("certificate: ES256 base64url alphabet", "certificate",
     mutate("certificate.design-doc.json", es256_base64url_alphabet)),
    ("attestation: ES384 cert with an ES256 sig", "attestation",
     mutate("attestation.design-doc.json", nested_cert_length_mismatch)),
    ("attestation: api present", "attestation",
     mutate("attestation.design-doc.json", lambda doc: doc.update(api="certs"))),
    ("attestation: top-level reqid", "attestation", with_reqid("attestation.design-doc.json")),
    ("info-request: no payload.reply", "info-request",
     mutate("info-request.design-doc.json", lambda doc: doc["payload"].pop("reply"))),
    ("info-request: payload.reply with https://", "info-request",
     mutate("info-request.design-doc.json", lambda doc: doc["payload"].update(reply="https://example.com"))),
    ("info-request: payload.reply with path", "info-request",
     mutate("info-request.design-doc.json", lambda doc: doc["payload"].update(reply="example.com/x"))),
    ("info-request: payload.reply single label", "info-request",
     mutate("info-request.design-doc.json", lambda doc: doc["payload"].update(reply="example"))),
    ("info-request: payload.reply trailing dot", "info-request",
     mutate("info-request.design-doc.json", lambda doc: doc["payload"].update(reply="example.com."))),
    ("info-request: payload.api rejected", "info-request",
     mutate("info-request.design-doc.json", lambda doc: doc["payload"].update(api="example.com"))),
    ("info-request: top-level api", "info-request",
     mutate("info-request.design-doc.json", lambda doc: doc.update(api="example.com"))),
    ("info-request: top-level reply", "info-request",
     mutate("info-request.design-doc.json", lambda doc: doc.update(reply="example.com"))),
    ("info-request: leftover type field", "info-request",
     mutate("info-request.design-doc.json", lambda doc: doc.update(type="info"))),
    ("cert-request: float in payload", "cert-request",
     mutate("cert-request.age.json", lambda doc: doc["payload"].update(ratio=1.5))),
    ("cert-request: nested float in payload", "cert-request",
     mutate("cert-request.age.json", lambda doc: doc["payload"].update(nested={"ratio": 1.5}))),
    ("cert-request: float in list", "cert-request",
     mutate("cert-request.age.json", lambda doc: doc["payload"].update(vals=[1, 1.5]))),
    ("cert-request: color not hex", "cert-request",
     mutate("cert-request.age.json", lambda doc: doc["payload"].update(color="blue"))),
    ("cert-request: color short hex", "cert-request",
     mutate("cert-request.age.json", lambda doc: doc["payload"].update(color="#fff"))),
    ("cert-request: color missing hash", "cert-request",
     mutate("cert-request.age.json", lambda doc: doc["payload"].update(color="336699"))),
    ("cert-request: color too long", "cert-request",
     mutate("cert-request.age.json", lambda doc: doc["payload"].update(color="#33669900"))),
    ("certificate: color invalid hex digit", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc["payload"].update(color="#GG0000"))),
    ("info-response: echoed qry reply with https://", "info-response",
     mutate("info-response.design-doc.json", lambda doc: doc["payload"]["qry"].update(reply="https://example.com"))),
    ("info-response: loose attribute in payload", "info-response",
     mutate("info-response.design-doc.json", lambda doc: doc["payload"].update(cn="James"))),
    ("info-response: non-string attribute", "info-response",
     mutate("info-response.design-doc.json", lambda doc: doc["payload"]["info"].update(age=18))),
    ("cert-request: payload.reply with https://", "cert-request",
     mutate("cert-request.age.json", lambda doc: doc["payload"].update(reply="https://shop.example"))),
    ("cert-request: client api rejected", "cert-request",
     mutate("cert-request.age.json", lambda doc: doc.update(api="https://api.example.com"))),
    ("cert-request: client api label rejected", "cert-request",
     mutate("cert-request.age.json", lambda doc: doc.update(api="api"))),
    ("attestation: echoed qry reply with https://", "attestation",
     mutate("attestation.design-doc.json", lambda doc: doc["payload"]["qry"].update(reply="https://shop.example"))),
    ("attestation: top-level reply", "attestation",
     mutate("attestation.design-doc.json", lambda doc: doc.update(reply="shop.example"))),
    ("any: payload without a recognised indicator", "signed-object-any",
     mutate("certificate.design-doc.json", lambda doc: doc.update(payload={"foo": "bar"}))),
    ("refresh: leftover payload.key", "refresh-request",
     mutate("refresh-request.json", lambda doc: doc["payload"].update(key="AAAA"))),
    ("refresh: missing start", "refresh-request", mutate("refresh-request.json", lambda doc: doc.pop("start"))),
    ("ack: missing expiry", "ack-request", mutate("ack-request.json", lambda doc: doc.pop("expiry"))),
    ("ack: short sig", "ack-request", mutate("ack-request.json", lambda doc: doc.update(sig="AAAA"))),
    ("wallet: no indicator", "wallet", {
        "pubkey": "dnrhrpr7-kbqkcpr7-eng1pffx-7atwre7z",
        "issuer": "shop.example",
        "start": 1,
        "expiry": 2,
        "payload": {},
        "alg": "ES256",
        "sig": SIG_ES256,
    }),
    ("certificate: top-level reqid", "certificate", with_reqid("certificate.design-doc.json")),
    ("envelope: top-level reqid", "signed-object", with_reqid("certificate.design-doc.json")),
    ("certificate: payload.reply with https://", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc["payload"].update(reply="https://shop.example"))),
    ("certificate: payload.reply trailing dot", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc["payload"].update(reply="shop.example."))),
    ("certificate: top-level reply", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc.update(reply="shop.example"))),
    ("certificate: api with path", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc.update(api="api.example.com/v1"))),
    ("cert-challenge: payload.reply with https://", "cert-challenge",
     challenge({
         "req": ["login"],
         "reply": "https://shop.example"
     })),
    ("cert-challenge: payload.reply single label", "cert-challenge", challenge({
        "req": ["login"],
        "reply": "shop"
    })),
    ("cert-challenge: payload.reply trailing dot", "cert-challenge",
     challenge({
         "req": ["login"],
         "reply": "shop.example."
     })),
    ("cert-challenge: top-level api", "cert-challenge", {
        **challenge({
            "req": ["login"],
            "reply": "shop.example"
        }), "api": "certs"
    }),
    ("cert-challenge: top-level reply", "cert-challenge", {
        **challenge({
            "req": ["login"],
            "reply": "shop.example"
        }), "reply": "shop.example"
    }),
    ("ack: missing action", "ack-request", mutate("ack-request.json", lambda doc: doc["payload"].pop("action"))),
    ("ack: action revoke", "ack-request", mutate("ack-request.json",
                                                 lambda doc: doc["payload"].update(action="revoke"))),
    ("ack: lifetime not allowed", "ack-request",
     mutate("ack-request.json", lambda doc: doc["payload"].update(lifetime=3600))),
    ("ack: missing action via signed-object-any", "signed-object-any",
     mutate("ack-request.json", lambda doc: doc["payload"].pop("action"))),
    ("refresh: missing action", "refresh-request",
     mutate("refresh-request.json", lambda doc: doc["payload"].pop("action"))),
    ("refresh: action ack", "refresh-request",
     mutate("refresh-request.json", lambda doc: doc["payload"].update(action="ack"))),
    ("revoke: missing action", "revoke-request", mutate("revoke-request.json",
                                                        lambda doc: doc["payload"].pop("action"))),
    ("revoke: action refresh", "revoke-request",
     mutate("revoke-request.json", lambda doc: doc["payload"].update(action="refresh"))),
    ("any: action nope", "signed-object-any",
     mutate("revoke-request.json", lambda doc: doc["payload"].update(action="nope"))),
    ("certificate: permit missing dot after star", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc["payload"].update(permit=["*example.com"]))),
    ("certificate: permit mid-name wildcard", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc["payload"].update(permit=["www.*.example.com"]))),
    ("certificate: permit trailing dot", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc["payload"].update(permit=["example.com."]))),
    ("certificate: permit wildcard trailing dot", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc["payload"].update(permit=["*.example.com."]))),
    ("certificate: permit with port", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc["payload"].update(permit=["example.com:443"]))),
    ("certificate: permit wildcard with port", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc["payload"].update(permit=["*.example.com:443"]))),
    ("certificate: permit with scheme", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc["payload"].update(permit=["https://example.com"]))),
    ("certificate: permit bare star-dot", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc["payload"].update(permit=["*."]))),
    ("certificate: permit empty list", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc["payload"].update(permit=[]))),
    ("certificate: login without permit", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc["payload"].pop("permit"))),
    ("certificate: 2fa without permit", "certificate",
     mutate("certificate.design-doc.json",
            lambda doc: (doc["payload"].update(cert=["2fa"]), doc["payload"].pop("permit")))),
    ("certificate: login permit star", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc["payload"].update(permit=["*"]))),
    ("certificate: login permit star and host", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc["payload"].update(permit=["*", "www.example.com"]))),
    ("cert-request: login without permit", "cert-request",
     mutate("cert-request.age.json",
            lambda doc: (doc["payload"].update(cert=["login"]), doc["payload"].pop("permit")))),
    ("cert-request: 2fa permit star", "cert-request",
     mutate("cert-request.age.json", lambda doc: doc["payload"].update(cert=["2fa"], permit=["*"]))),
    ("unsigned-object: login without permit", "unsigned-object",
     mutate("certificate.design-doc.json", lambda doc: doc["payload"].pop("permit"))),
    ("attestation: login cert without permit", "attestation",
     mutate("attestation.design-doc.json", lambda doc: doc["payload"]["cert"]["payload"].pop("permit"))),
    ("attestation: login qry without reply", "attestation",
     mutate("attestation.design-doc.json", lambda doc: doc["payload"]["qry"].pop("reply"))),
    ("cert-challenge: login without reply", "cert-challenge", challenge({
        "req": ["login"]
    })),
    ("cert-challenge: 2fa without reply", "cert-challenge", challenge({
        "req": ["2fa"]
    })),
    ("certificate: show_on bare string", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc["payload"].update(show_on="example.com"))),
    ("certificate: show_on glued wildcard", "certificate",
     mutate("certificate.design-doc.json", lambda doc: doc["payload"].update(show_on=["*example.com"]))),
    ("cert-request: show_on without cert list", "cert-request",
     mutate("cert-request.no-cert.json", lambda doc: doc["payload"].update(show_on=["example.com"]))),
    ("cert-request: permit wildcard without cert list", "cert-request",
     mutate("cert-request.no-cert.json", lambda doc: doc["payload"].update(permit=["*.shop.example"]))),
    ("issuer-error: unknown code", "issuer-error", {
        "error": "nope",
        "message": "api is not a host name"
    }),
    ("issuer-error: missing message", "issuer-error", {
        "error": "bad_reply"
    }),
    ("issuer-error: message not a string", "issuer-error", {
        "error": "bad_action",
        "message": 1
    }),
]
for label, type_name, doc in NEGATIVE:
    check(label, type_name + ".schema.json", doc, False)

check("apiLabel: scheme rejected", ref("apiLabel"), "https://api.example.com", False)
check("apiLabel: trailing dot", ref("apiLabel"), "api.", False)
check("apiLabel: dotted trailing dot", ref("apiLabel"), "api.example.com.", False)
check("apiLabel: path rejected", ref("apiLabel"), "api.example.com/v1", False)
check("apiIssuerInput: http scheme rejected", ref("apiIssuerInput"), "http://api.example.com", False)
check("apiIssuerInput: trailing dot rejected", ref("apiIssuerInput"), "https://api.example.com.", False)
check("apiIssuerInput: bare trailing dot rejected", ref("apiIssuerInput"), "api.example.com.", False)
check("apiIssuerInput: path rejected", ref("apiIssuerInput"), "api.example.com/v1", False)
check("apiIssuerInput: empty rejected", ref("apiIssuerInput"), "", False)

print("\nFAILURES:", FAILS)
sys.exit(1 if FAILS else 0)
