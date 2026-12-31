import re
import unicodedata
from urllib.parse import urljoin, urlparse, urlsplit, urlunsplit

from flask import request
from marshmallow import ValidationError, validate

from CTFd.constants.languages import LANGUAGE_NAMES
from CTFd.models import Users
from CTFd.utils.countries import lookup_country_code
from CTFd.utils.user import get_current_user, is_admin

EMAIL_REGEX = r"(^[^@\s]+@[^@\s]+\.[^@\s]+$)"
MAX_URL_LENGTH = 2048
HEX_COLOR_REGEX = re.compile(r"^#[0-9a-fA-F]{6}$")


def is_safe_url(target):
    """
    is_safe_url and _is_safe_url is mostly ported from Pallets snippets and Django's url_has_allowed_host_and_scheme
    """
    # Remove any leading and trailing C0 control or space from input.
    # C0 control is U+0000 NULL to U+001F inclusive
    # Space is 0x20 so the range covers all of these
    target = target.strip("".join(chr(i) for i in range(0x21)))
    # Remove tabs or newlines at any point according to URL spec
    target = target.translate({ord(c): None for c in "\t\n\r"})
    # Handle any falsy values after cleaning
    if not target:
        return False
    # Chrome treats \ completely as / in paths but it could be part of some
    # basic auth credentials so we need to check both URLs.
    return _is_safe_url(target) and _is_safe_url(target.replace("\\", "/"))


def _is_safe_url(target):
    # TODO: CTFd 4.0 In Django this was renamed to `url_has_allowed_host_and_scheme`. Consider similar.
    if target.startswith("///") or len(target) > MAX_URL_LENGTH:
        # urlsplit does not perform validation of inputs. Unicode normalization
        # is very slow on Windows and can be a DoS attack vector.
        # https://docs.python.org/3/library/urllib.parse.html#url-parsing-security
        return False
    try:
        url_info = urlsplit(target)
    except ValueError:  # e.g. invalid IPv6 addresses
        return False
    # Forbid URLs like http:///example.com - with a scheme, but without a
    # hostname. In that URL, example.com is not the hostname but, a path
    # component. However, Chrome will still consider example.com to be the
    # hostname, so we must not allow this syntax.
    if not url_info.netloc and url_info.scheme:
        return False
    # Forbid URLs that start with control characters. Some browsers (like
    # Chrome) ignore quite a few control characters at the start of a
    # URL and might consider the URL as scheme relative.
    if unicodedata.category(target[0])[0] == "C":
        return False
    # The below came from Pallets snippets however it is insufficient
    ref_url = urlparse(request.host_url)
    test_url = urlparse(urljoin(request.host_url, target))
    return test_url.scheme in ("http", "https") and ref_url.netloc == test_url.netloc


def validate_url(url):
    return urlparse(url).scheme.startswith("http")


def validate_email(email):
    # https://github.com/django/django/blob/bc9b6251e0b54c3b5520e3c66578041cc17e4a28/django/core/validators.py#L257
    if not email or "@" not in email or len(email) > 320:
        return False
    return bool(re.match(EMAIL_REGEX, email))


EMAIL_ADDRESS_ERROR = "Emails must be a properly formatted email address"
WEBSITE_ERROR = "Websites must be a proper URL starting with http or https"
LOCAL_PART_SPECIALS = "!#$%&'*+-/=?^_`{|}~"


def _is_valid_local_part(local_part):
    if local_part.startswith(".") or local_part.endswith(".") or ".." in local_part:
        return False
    for character in local_part:
        if character == ".":
            continue
        if character.isascii():
            if not (character.isalnum() or character in LOCAL_PART_SPECIALS):
                return False
        elif character.isspace() or unicodedata.category(character) == "Cc":
            return False
    return True


def validate_email_address(email):
    if not isinstance(email, str):
        raise ValidationError(EMAIL_ADDRESS_ERROR)
    try:
        validate.Email(error=EMAIL_ADDRESS_ERROR)(email)
        return email
    except ValidationError:
        pass
    local_part, separator, domain_part = email.rpartition("@")
    if (
        not separator
        or not local_part
        or not domain_part
        or local_part.isascii()
        or not _is_valid_local_part(local_part)
    ):
        raise ValidationError(EMAIL_ADDRESS_ERROR)
    validate.Email(error=EMAIL_ADDRESS_ERROR)(f"a@{domain_part}")
    return email


def _encode_idna_url(url):
    try:
        parts = urlsplit(url)
        hostname = parts.hostname
        if not hostname:
            return url
        ascii_hostname = hostname.encode("idna").decode("ascii")
        if ascii_hostname == hostname:
            return url
        userinfo = ""
        if parts.username is not None:
            userinfo = parts.username
            if parts.password is not None:
                userinfo += f":{parts.password}"
            userinfo += "@"
        netloc = f"{userinfo}{ascii_hostname}"
        if parts.port is not None:
            netloc += f":{parts.port}"
        return urlunsplit(
            (parts.scheme, netloc, parts.path, parts.query, parts.fragment)
        )
    except (UnicodeError, ValueError):
        return url


def validate_website(website):
    if website:
        validate.URL(error=WEBSITE_ERROR, schemes={"http", "https"})(
            _encode_idna_url(website)
        )
    return True


def unique_email(email, model=Users):
    obj = model.query.filter_by(email=email).first()
    if is_admin():
        if obj:
            raise ValidationError("Email address has already been used")
    if obj and obj.id != get_current_user().id:
        raise ValidationError("Email address has already been used")


def validate_country_code(country_code):
    if country_code.strip() == "":
        return
    if lookup_country_code(country_code) is None:
        raise ValidationError("Invalid Country")


def validate_language(language):
    if language.strip() == "":
        return
    if LANGUAGE_NAMES.get(language) is None:
        raise ValidationError("Invalid Language")


def validate_hex_color(color):
    """Return True if color is a 6 digit hex color"""
    return bool(HEX_COLOR_REGEX.fullmatch(color))
