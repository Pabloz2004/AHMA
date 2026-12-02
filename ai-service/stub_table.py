"""The fixed diagnosis table of stub mode (AI_MODE=stub).

Each row is matched by keywords in the symptom (case does not matter). The rows are checked
from top to bottom; the safety-critical row comes first. A symptom that matches no row gets
an empty probable cause (exception E.3 of AHMA-05).
"""

STUB_TABLE = [
    {
        "kind": "Any appliance",
        "keywords": ["gas", "burning", "smoke", "sparks", "spark", "carbon monoxide", "scorch"],
        "example": "I smell gas near the furnace",
        "probableCause": "A gas leak or an electrical fault may be causing this. It can lead to a fire or to poisoning.",
        "recommendedStep": "Stop using the appliance now. If it is safe, turn it off at the breaker or close the gas valve, "
        "then leave the area. If you smell gas, call your gas company or 911 from outside.",
        "safetyCritical": True,
    },
    {
        "kind": "HVAC unit",
        "keywords": ["airflow", "air flow", "vents", "blowing warm", "not heating", "thermostat"],
        "example": "Weak airflow from the vents",
        "probableCause": "A dirty or clogged air filter is blocking the airflow.",
        "recommendedStep": "Turn the system off, replace the air filter with a new one of the same size, and turn it back on. "
        "Check the filter every 1 to 3 months.",
        "safetyCritical": False,
    },
    {
        "kind": "Refrigerator",
        "keywords": ["not cooling", "freezer", "frost", "warm inside", "too warm", "fridge"],
        "example": "Not cooling well and the freezer is frosted",
        "probableCause": "Dirty condenser coils or a blocked air vent inside the refrigerator.",
        "recommendedStep": "Unplug the refrigerator, vacuum the condenser coils at the back or bottom, and move food away "
        "from the vents. Plug it back in and give it 24 hours to cool down.",
        "safetyCritical": False,
    },
    {
        "kind": "Washing machine",
        "keywords": ["shakes", "shaking", "vibrat", "wobble", "banging", "walks"],
        "example": "The washer shakes hard during the spin cycle",
        "probableCause": "The load is unbalanced or the washing machine is not level.",
        "recommendedStep": "Stop the cycle, spread the clothes evenly in the drum, and turn the feet so the washer sits "
        "level and firm on the floor.",
        "safetyCritical": False,
    },
    {
        "kind": "Washing machine",
        "keywords": ["not draining", "won't drain", "will not drain", "water left", "standing water"],
        "example": "Water is left in the drum after the cycle, it is not draining",
        "probableCause": "A clogged drain pump filter or a bent drain hose.",
        "recommendedStep": "Unplug the washer, put a towel down, and clean the drain pump filter behind the small panel at "
        "the bottom front. Make sure the drain hose is not bent.",
        "safetyCritical": False,
    },
    {
        "kind": "Water heater",
        "keywords": ["no hot water", "lukewarm", "not hot", "cold water only"],
        "example": "No hot water in the morning",
        "probableCause": "The heating element or the thermostat is not working, or sediment has built up in the tank.",
        "recommendedStep": "Check that the breaker is on and press the reset button on the water heater. If the water is "
        "still not hot, have the heating element checked.",
        "safetyCritical": False,
    },
]


def stub_diagnosis(appliance_model: str, symptom: str) -> dict:
    """Returns the diagnosis of the first row whose keyword appears in the symptom."""
    del appliance_model  # The stub answers from the symptom only.
    text = symptom.lower()
    for row in STUB_TABLE:
        if any(keyword in text for keyword in row["keywords"]):
            return {
                "probableCause": row["probableCause"],
                "recommendedStep": row["recommendedStep"],
                "safetyCritical": row["safetyCritical"],
            }
    return {"probableCause": "", "recommendedStep": "", "safetyCritical": False}
