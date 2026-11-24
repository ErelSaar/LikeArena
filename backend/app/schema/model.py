"""
Pydantic schema for the LikeArena model JSON format.
Mirrors the TypeScript types in frontend/src/modules/types.ts exactly.
"""
from __future__ import annotations
from typing import Any, Literal, Optional, Union
from pydantic import BaseModel, Field


class Distribution(BaseModel):
    type: str  # Constant, EXPO, NORM, TRIA, UNIF, WEIB, ERLA, LOGN, BETA, GAMM, Expression, Schedule
    value: Optional[float] = None
    mean: Optional[float] = None
    std_dev: Optional[float] = Field(None, alias='stdDev')
    min: Optional[float] = None
    mode: Optional[float] = None
    max: Optional[float] = None
    scale: Optional[float] = None
    shape: Optional[float] = None
    exp_mean: Optional[float] = Field(None, alias='expMean')
    k_value: Optional[int] = Field(None, alias='kValue')
    log_mean: Optional[float] = Field(None, alias='logMean')
    log_std_dev: Optional[float] = Field(None, alias='logStdDev')
    alpha: Optional[float] = None
    beta: Optional[float] = None
    expression: Optional[str] = None
    schedule_name: Optional[str] = Field(None, alias='scheduleName')
    units: Optional[str] = 'Minutes'

    class Config:
        populate_by_name = True


# --- Flowchart Module Configs ---

class CreateConfig(BaseModel):
    name: str
    entity_type: str = Field('Entity 1', alias='entityType')
    time_between_arrivals: Distribution = Field(alias='timeBetweenArrivals')
    entities_per_arrival: Union[int, str] = Field(1, alias='entitiesPerArrival')
    max_arrivals: int = Field(-1, alias='maxArrivals')
    first_creation: float = Field(0, alias='firstCreation')

    class Config:
        populate_by_name = True


class ProcessResourceEntry(BaseModel):
    resource_name: str = Field(alias='resourceName')
    quantity: Union[int, str] = 1

    class Config:
        populate_by_name = True


class ProcessConfig(BaseModel):
    name: str
    type: str = 'Standard'
    action: str = 'Seize Delay Release'
    priority: str = 'Medium(2)'
    resources: list[ProcessResourceEntry] = []
    delay_type: Optional[str] = Field(None, alias='delayType')
    delay: Optional[Distribution] = None
    units: str = 'Minutes'
    allocation: str = Field('Value Added', alias='allocation')

    class Config:
        populate_by_name = True


class DecideOutput(BaseModel):
    label: str
    value: str


class DecideConfig(BaseModel):
    name: str
    type: str = '2-Way by Chance'
    percent_true: Optional[float] = Field(50, alias='percentTrue')
    condition: Optional[str] = None
    outputs: Optional[list[DecideOutput]] = None

    class Config:
        populate_by_name = True


class BatchConfig(BaseModel):
    name: str
    type: str = 'Permanent'
    batch_size: Union[int, str] = Field(2, alias='batchSize')
    rule: str = 'Any Entity'
    attribute_name: Optional[str] = Field(None, alias='attributeName')
    save_criterion: str = Field('Last', alias='saveCriterion')
    representative_entity_type: str = Field('Entity 1', alias='representativeEntityType')

    class Config:
        populate_by_name = True


class SeparateConfig(BaseModel):
    name: str
    type: str = 'Duplicate Original'
    num_duplicates: Optional[Union[int, str]] = Field(1, alias='numDuplicates')
    member_attributes: Optional[str] = Field(None, alias='memberAttributes')
    percent_cost_to_members: Optional[float] = Field(0, alias='percentCostToMembers')

    class Config:
        populate_by_name = True


class AssignEntry(BaseModel):
    type: str = 'Attribute'
    attribute_name: Optional[str] = Field(None, alias='attributeName')
    variable_name: Optional[str] = Field(None, alias='variableName')
    value: str = ''

    class Config:
        populate_by_name = True


class AssignConfig(BaseModel):
    name: str
    assignments: list[AssignEntry] = []


class RecordConfig(BaseModel):
    name: str
    type: str = 'Count'
    value: Optional[str] = None
    counter_name: Optional[str] = Field(None, alias='counterName')
    tally_name: Optional[str] = Field(None, alias='tallyName')
    attribute: Optional[str] = None
    record_into: Optional[str] = Field(None, alias='recordInto')

    class Config:
        populate_by_name = True


class DisposeConfig(BaseModel):
    name: str
    record_entity_statistics: bool = Field(True, alias='recordEntityStatistics')

    class Config:
        populate_by_name = True


# --- Data Modules ---

class EntityData(BaseModel):
    name: str
    picture: str = 'Person'
    initial_picture: str = Field('Person', alias='initialPicture')
    cost_per_hour: Optional[float] = Field(0, alias='costPerHour')

    class Config:
        populate_by_name = True


class QueueData(BaseModel):
    name: str
    type: str = 'FIFO'
    attribute_name: Optional[str] = Field(None, alias='attributeName')
    shared: bool = False

    class Config:
        populate_by_name = True


class ResourceData(BaseModel):
    name: str
    type: str = 'Fixed Capacity'
    capacity: int = 1
    schedule_name: Optional[str] = Field(None, alias='scheduleName')
    cost_per_busy: float = Field(0, alias='costPerBusy')
    cost_per_hour: float = Field(0, alias='costPerHour')
    cost_per_use: float = Field(0, alias='costPerUse')

    class Config:
        populate_by_name = True


class VariableData(BaseModel):
    name: str
    initial_value: Union[float, str] = Field(0, alias='initialValue')
    rows: int = 1
    columns: int = 1

    class Config:
        populate_by_name = True


class ScheduleEntry(BaseModel):
    value: float
    duration: float


class ScheduleData(BaseModel):
    name: str
    type: str = 'Capacity'
    time_units: str = Field('Hours', alias='timeUnits')
    durations: list[ScheduleEntry] = []

    class Config:
        populate_by_name = True


class SetMember(BaseModel):
    name: str


class SetData(BaseModel):
    name: str
    type: str = 'Resource'
    members: list[SetMember] = []


class DataModules(BaseModel):
    entities: list[EntityData] = []
    queues: list[QueueData] = []
    resources: list[ResourceData] = []
    variables: list[VariableData] = []
    schedules: list[ScheduleData] = []
    sets: list[SetData] = []


class NodePosition(BaseModel):
    x: float
    y: float


class ArenaNode(BaseModel):
    id: str
    type: str
    position: NodePosition
    config: dict[str, Any]  # Keep as dict for flexible parsing


class ArenaEdge(BaseModel):
    id: str
    source: str
    target: str
    source_handle: str = Field('out', alias='sourceHandle')
    target_handle: str = Field('in', alias='targetHandle')
    label: Optional[str] = None

    class Config:
        populate_by_name = True


class RunSetup(BaseModel):
    replications: int = 1
    replication_length: float = Field(480, alias='replicationLength')
    time_unit: str = Field('Minutes', alias='timeUnit')
    warmup_period: float = Field(0, alias='warmupPeriod')
    hours_per_day: float = Field(8, alias='hoursPerDay')
    terminate_by_condition: bool = Field(False, alias='terminateByCondition')
    terminate_condition: Optional[str] = Field(None, alias='terminateCondition')

    class Config:
        populate_by_name = True


class ModelMetadata(BaseModel):
    title: str = 'Untitled Model'
    analyst: str = ''
    description: str = ''


class ArenaModel(BaseModel):
    version: str = '1.0'
    metadata: ModelMetadata = ModelMetadata()
    run_setup: RunSetup = Field(default_factory=RunSetup, alias='runSetup')
    nodes: list[ArenaNode] = []
    edges: list[ArenaEdge] = []
    data_modules: DataModules = Field(default_factory=DataModules, alias='dataModules')

    class Config:
        populate_by_name = True
