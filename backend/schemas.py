from typing import Optional
from pydantic import BaseModel, Field


class RegisterRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    email: str = Field(..., min_length=5, max_length=160)
    password: str = Field(..., min_length=6, max_length=120)
    role: str = Field(default="customer", pattern="^(customer|manager|staff)$")
    phone: Optional[str] = "+880 1700-000000"
    address: Optional[str] = "Campus Residence"
    calorie_limit: Optional[int] = Field(default=2000, ge=800, le=6000)
    customer_type: Optional[str] = Field(default="regular", pattern="^(membership_holder|regular)$")
    restaurant_id: Optional[int] = 1


class LoginRequest(BaseModel):
    full_name: str = Field(..., min_length=1, max_length=120)
    email: str = Field(..., min_length=3, max_length=160)
    role: str = Field(default="customer", pattern="^(customer|manager|staff)$")
    restaurant_id: Optional[int] = 1
    password: Optional[str] = None


class ProfileUpdateRequest(BaseModel):
    full_name: str = Field(..., min_length=2, max_length=120)
    address: str = Field(..., min_length=2, max_length=255)
    phone: str = Field(..., min_length=5, max_length=40)
    calorie_limit: int = Field(..., ge=800, le=6000)
    diet_restriction_ids: list[int] = []
    allergies: list[dict] = []  # [{"allergen_id": 1, "severity": "severe"}]


class MealPreferenceRequest(BaseModel):
    item_id: int
    preference_type: str = Field(default="preferred", pattern="^(favorite|preferred|avoid)$")
    portion_preference: str = Field(default="regular", pattern="^(small|regular|large)$")
    notes: Optional[str] = None


class SubscribeRequest(BaseModel):
    plan_id: int
    month_year: str = Field(..., pattern=r"^\d{4}-\d{2}$")
    monthly_budget: float = Field(..., gt=0)
    preferred_schedule: Optional[str] = "Mon-Sun • Lunch & Dinner"


class BudgetUpdateRequest(BaseModel):
    monthly_budget: float = Field(..., gt=0)
    preferred_schedule: Optional[str] = None


class BookingCreateRequest(BaseModel):
    subscription_id: int
    restaurant_id: int
    menu_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    entry_no: int = Field(..., ge=1)
    quantity: int = Field(default=1, ge=1, le=20)
    portion_size: str = Field(default="regular", pattern="^(small|regular|large)$")
    special_request: Optional[str] = None
    allergen_acknowledged: bool = False


class BookingModifyRequest(BaseModel):
    quantity: int = Field(..., ge=1, le=20)
    portion_size: str = Field(default="regular", pattern="^(small|regular|large)$")
    special_request: Optional[str] = None


class PaymentCreateRequest(BaseModel):
    invoice_id: int
    amount: float = Field(..., gt=0)
    payment_method: str = Field(default="card", pattern="^(card|bank_transfer|mobile_banking|cash)$")
    transaction_ref: Optional[str] = None
    notes: Optional[str] = None


class FeedbackCreateRequest(BaseModel):
    record_id: int
    rating: int = Field(..., ge=1, le=5)
    taste_rating: int = Field(..., ge=1, le=5)
    freshness_rating: int = Field(..., ge=1, le=5)
    portion_rating: int = Field(..., ge=1, le=5)
    complaint_type: str = Field(
        default="none",
        pattern="^(none|poor_quality|incorrect_item|missing_item|insufficient_portion|other)$",
    )
    comment: Optional[str] = Field(default=None, max_length=500)


class MealPlanCreateRequest(BaseModel):
    plan_name: str = Field(..., min_length=2, max_length=120)
    meals_per_month: int = Field(..., ge=1, le=120)
    monthly_price: float = Field(..., ge=0)
    meal_slots: str = "Breakfast, Lunch, Dinner"
    description: Optional[str] = None
    is_active: bool = True


class MealItemCreateRequest(BaseModel):
    item_name: str = Field(..., min_length=2, max_length=120)
    category: str = Field(..., pattern="^(Seafood|Vegetarian|BBQ / Meat)$")
    description: str = Field(..., min_length=5, max_length=260)
    availability_status: str = Field(default="available", pattern="^(available|limited|unavailable)$")
    calories: int = Field(..., ge=50, le=3000)
    price: float = Field(..., ge=0)
    image_url: Optional[str] = None
    highlight_1: Optional[str] = "Fresh Daily"
    highlight_2: Optional[str] = "Balanced"
    highlight_3: Optional[str] = "Chef Special"
    is_vegetarian: bool = False
    is_non_veg: bool = False
    is_gluten_free: bool = False
    is_keto: bool = False
    is_lactose_free: bool = False
    protein_g: int = 0
    carbs_g: int = 0
    allergen_ids: list[int] = []


class DailyMenuUpsertRequest(BaseModel):
    menu_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    modify_cutoff_time: str
    booking_cutoff_time: str
    notes: Optional[str] = None


class MenuEntryCreateRequest(BaseModel):
    menu_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    item_id: int
    meal_slot: str = Field(..., pattern="^(Breakfast|Lunch|Dinner|Snacks)$")
    available_qty: int = Field(..., ge=0)
    price_on_day: float = Field(..., ge=0)


class AdjustmentCreateRequest(BaseModel):
    subscription_id: int
    billing_month: str = Field(..., pattern=r"^\d{4}-\d{2}$")
    adjustment_type: str = Field(
        ..., pattern="^(credit|discount|substitution|penalty|carry_forward|refund)$"
    )
    amount: float
    reason: str = Field(..., min_length=3, max_length=255)
    restaurant_id: Optional[int] = None
    menu_date: Optional[str] = None
    entry_no: Optional[int] = None
    booking_no: Optional[int] = None


class FeedbackResponseRequest(BaseModel):
    restaurant_response: str = Field(..., min_length=2, max_length=500)


class PrepUpsertRequest(BaseModel):
    item_id: int
    prep_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    meal_slot: str = Field(..., pattern="^(Breakfast|Lunch|Dinner|Snacks)$")
    prep_mode: str = Field(default="batch", pattern="^(batch|cook_to_order|hybrid)$")
    forecast_qty: int = Field(default=0, ge=0)
    prepared_qty: int = Field(default=0, ge=0)
    served_qty: int = Field(default=0, ge=0)
    actual_qty: int = Field(default=0, ge=0)
    leftover_qty: int = Field(default=0, ge=0)
    prep_status: str = Field(default="pending", pattern="^(pending|in_progress|ready|completed)$")
    notes: Optional[str] = None


class DeliveryConfirmRequest(BaseModel):
    restaurant_id: int
    menu_date: str
    entry_no: int
    booking_no: int
    confirmation_status: str = Field(..., pattern="^(delivered|collected|missed|partial)$")
    qty_received: int = Field(..., ge=0)
    substitution_applied: Optional[str] = None
    notes: Optional[str] = None


class MealIssueCreateRequest(BaseModel):
    restaurant_id: int
    menu_date: str
    entry_no: int
    booking_no: int
    issue_type: str = Field(
        ...,
        pattern="^(missing_item|incorrect_item|poor_quality|late_delivery|allergy_concern|portion_issue)$",
    )
    description: str = Field(..., min_length=4, max_length=400)


class MealIssueUpdateRequest(BaseModel):
    resolution_status: str = Field(..., pattern="^(open|investigating|resolved)$")
    resolution_note: Optional[str] = None


class CartItemAddRequest(BaseModel):
    item_id: int
    selected_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    quantity: int = Field(default=1, ge=1, le=50)


class CartSyncItem(BaseModel):
    item_id: int
    quantity: int = Field(default=1, ge=1, le=50)
    selected_date: Optional[str] = None


class CartSyncRequest(BaseModel):
    items: list[CartSyncItem] = []


class MealPlanPayRequest(BaseModel):
    subscription_id: int
    payment_method: str = Field(default="mobile_banking", pattern="^(card|bank_transfer|mobile_banking|cash)$")
    transaction_ref: Optional[str] = None
    notes: Optional[str] = None


class CartPayRequest(BaseModel):
    payment_method: str = Field(default="mobile_banking", pattern="^(card|bank_transfer|mobile_banking|cash)$")
    transaction_ref: Optional[str] = None
    notes: Optional[str] = None
    cart_item_ids: Optional[list[int]] = None


class ConsumptionStatusUpdateRequest(BaseModel):
    status: str = Field(..., pattern="^(consumed|unconsumed)$")


class CustomerDeliveryUpdateRequest(BaseModel):
    status: str = Field(..., pattern="^(delivered|pending)$")


class MenuEntryUpdateRequest(BaseModel):
    item_id: Optional[int] = None
    meal_slot: Optional[str] = Field(default=None, pattern="^(Breakfast|Lunch|Dinner|Snacks)$")
    available_qty: Optional[int] = Field(default=None, ge=0)
    price_on_day: Optional[float] = Field(default=None, ge=0)


class PaymentStatusUpdateRequest(BaseModel):
    payment_status: str = Field(..., pattern="^(paid|unpaid)$")
    reason: Optional[str] = Field(default=None, max_length=255)


class PrepStatusUpdateRequest(BaseModel):
    item_id: int
    prep_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    meal_slot: str = Field(..., pattern="^(Breakfast|Lunch|Dinner|Snacks)$")
    prep_status: str = Field(..., pattern="^(pending|ready|completed)$")


class OrderPrepStatusRequest(BaseModel):
    menu_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    entry_no: int
    booking_no: int
    prep_status: str = Field(..., pattern="^(pending|ready|completed)$")
