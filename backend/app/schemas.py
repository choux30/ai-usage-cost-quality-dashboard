from datetime import date
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator

Name = Annotated[str, Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9_. -]{0,59}$")]
Key = Annotated[str, Field(pattern=r"^[A-Za-z0-9_:-]{1,100}$")]
Count = Annotated[int, Field(ge=0, le=1000000000)]
Rate = Annotated[Decimal, Field(ge=0, max_digits=20, decimal_places=9)]
Money = Annotated[Decimal, Field(ge=0, max_digits=18, decimal_places=2)]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Usage(Strict):
    id: Key
    occurred_at: AwareDatetime
    application: Name
    feature: Name
    provider: Name
    model: Name
    input_tokens: Count
    output_tokens: Count
    cached_input_tokens: Count | None = None
    request_count: Count = Field(default=1, gt=0)
    latency_ms: Count | None = None
    status: Literal["success", "error", "abstained"]
    task_id: Key | None = None
    supersedes: Key | None = None

    @model_validator(mode="after")
    def validate_cache(self):
        if (self.cached_input_tokens or 0) > self.input_tokens:
            raise ValueError("Cached tokens exceed input tokens")
        return self


class Quality(Strict):
    id: Key
    application: Name
    feature: Name
    provider: Name
    model: Name
    day: date
    metric: Literal[
        "eval_pass_rate",
        "citation_coverage",
        "human_rating",
        "abstention_rate",
        "error_rate",
    ]
    numerator: Count
    denominator: Count = Field(gt=0)
    source: Name

    @model_validator(mode="after")
    def validate_range(self):
        if self.numerator > self.denominator * (
            5 if self.metric == "human_rating" else 1
        ):
            raise ValueError("Numerator exceeds scale")
        return self


class RateRow(Strict):
    provider: Name
    model: Name
    input_rate: Rate
    output_rate: Rate
    cached_rate: Rate | None = None
    unit: Literal[1000, 1000000]
    title: Name
    url: str = Field(pattern=r"^(https://[^ ]+|seed://illustrative)$", max_length=300)
    accessed: date
    review_by: date


class Book(Strict):
    version: Name
    currency: Literal["USD"]
    effective_from: date
    effective_to: date | None = None
    rows: list[RateRow] = Field(min_length=1)

    @model_validator(mode="after")
    def check(self):
        if self.effective_to and self.effective_from >= self.effective_to:
            raise ValueError("Empty effective window")
        if len({(r.provider, r.model) for r in self.rows}) != len(self.rows):
            raise ValueError("Repeated model")
        return self


class Batch(Strict):
    key: Key
    rows: list[dict] = Field(min_length=1, max_length=5000)
    kind: Literal["usage", "quality"] = "usage"


class Import(Batch):
    mapping: dict[str, Name]
    commit: bool = False


class Report(BaseModel):
    received: int
    accepted: int
    duplicates: int
    rejected: int
    issues: list[dict]
    committed: bool


class Budget(Strict):
    application: Name
    month: date
    amount: Money = Field(gt=0)
    thresholds: list[Annotated[int, Field(gt=0, le=1000)]] = Field(
        default=[75, 90, 100], min_length=1
    )


class Window(Strict):
    start: date
    end: date
    application: Name | None = None
    provider: Name | None = None
    feature: Name | None = None
    model: Name | None = None

    @model_validator(mode="after")
    def check(self):
        if self.start > self.end:
            raise ValueError("Start must precede end")
        return self


class Reprice(Window):
    versions: list[Name] = Field(min_length=2, max_length=2)


class Invoice(Strict):
    start: date
    end: date
    provider: Name
    invoice: Money
    save: bool = False


class Totals(BaseModel):
    model_config = ConfigDict(extra="allow")
    spend: Decimal | None
    events: int
    tasks: int
    successes: int
    cost_per_success: Decimal | None
    versions: list[str]
    unpriced: int


class Page(BaseModel):
    total: int
    rows: list[dict]
