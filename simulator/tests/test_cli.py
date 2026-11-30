from villwick_sim.__main__ import DEFAULT_GROUND_TRUTH, DEFAULT_OUT, build_parser, read_env_file


def test_env_file_reader_handles_comments_quotes_and_blank_lines(tmp_path):
    env = tmp_path / ".env"
    env.write_text('# comment\n\nDATABASE_URL="postgresql://u:p@h:5432/db"\nOTHER=value # not stripped\nNOEQUALS\n',
                   encoding="utf-8")
    values = read_env_file(env)
    assert values["DATABASE_URL"] == "postgresql://u:p@h:5432/db"
    assert "NOEQUALS" not in values


def test_missing_env_file_gives_nothing(tmp_path):
    assert read_env_file(tmp_path / "missing.env") == {}


def test_defaults_are_a_small_run_that_does_not_load():
    args = build_parser().parse_args([])
    assert args.tier == "dev" and args.load is False and args.seed == 20241101
    assert args.out == DEFAULT_OUT and args.ground_truth == DEFAULT_GROUND_TRUTH
    assert DEFAULT_OUT.parts[-2:] == ("simulator", "output")


def test_load_flags():
    args = build_parser().parse_args(["--tier", "baseline", "--load", "--keep"])
    assert args.tier == "baseline" and args.load and args.keep
