from app.services.ai import _parse_questions


def test_parse_normal_json():
    result = _parse_questions('{"questions": ["题1", "题2"]}', 2)

    assert result == ["题1", "题2"]


def test_parse_json_wrapped_in_code_fence():
    text = '```json\n{"questions": ["题1"]}\n```'

    result = _parse_questions(text, 1)

    assert result == ["题1"]


def test_parse_plain_text_list():
    text = "1. 第一题\n2. 第二题"

    result = _parse_questions(text, 2)

    assert len(result) == 2

def test_parse_bare_json_array():
    result = _parse_questions('["题1", "题2"]', 2)

    assert result == ["题1", "题2"]