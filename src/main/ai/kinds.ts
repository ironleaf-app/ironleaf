// What each of the assistant's actions does to the notes, in one word. "Ask first" reads this and nothing else, so an
// action is either known here or it waits.
//
// reads     looks, and changes nothing
// adds      makes something new, or adds to what is there: done at once, with Undo
// marks     one small thing asked for in so many words (a tick, a day, a status, a bill paid): done at once, with Undo
// arranges  moves cards on a board or changes how a view shows: no note's words change, and Undo puts it back whole
// changes   rewords, moves or replaces something the person already has: waits when they want to be asked
// removes   takes something away: waits when they want to be asked
// sends     leaves this computer, or hands something of theirs over: always waits

export type Kind = 'reads' | 'adds' | 'marks' | 'arranges' | 'changes' | 'removes' | 'sends';

const KINDS: Record<Exclude<Kind, 'reads'>, string> = {
  adds: `create_note create_folder set_reminder remember log_entry add_row copy_project_file make_template edit_project_file
    capture daily_note template_apply template_create template_from_note note_to_pdf design_document office_make skill_save
    project_create project_add_next_step project_add_item project_log_update project_pin_file project_save_file note_attach_file
    canvas_create canvas_add dashboard_create dashboard_add_sources saved_view_create asset_add
    note_create note_append folder_create reminder_set
    finance_bill_add finance_receipt_add finance_account_add finance_budget_add document_add meeting_capture_item meeting_series_add
    meeting_prep_sheet meeting_add weekly_add_meeting_review weekly_update_create weekly_update_add_section weekly_update_gather
    device_add site_add quote_add quote_add_from_text vendor_add purchase_order_add contract_add memory_album_add creative_project_add
    business_release_add business_support_add business_customer_add business_campaign_add system_machine_add system_service_add
    system_health_note system_runbooks_write goal_add list_create list_add_item home_appliance_add home_maintenance_add
    home_seasonal_pack vehicle_trip_add vehicle_add vehicle_fuel_add vehicle_service_add career_contact_add career_application_add
    career_interview_add travel_trip_add travel_itinerary_add travel_expense_add travel_import_calendar publication_edition_start
    publication_edition_build publication_item_add publication_setup puzzle_generate health_checkin_log health_session_log
    health_meal_log health_appointment_add family_event_add family_activity_add family_milestone_add family_reward_log habit_log`,
  marks: `tick_task reschedule_task forget project_tick_next_step project_set_field project_change_item project_move_item
    meeting_action_tick goal_milestone_done home_maintenance_done list_set_status system_runbook_mark_run system_action_result
    weekly_update_mark_sent weekly_update_set_metric puzzle_solve_time saved_view_set_property
    finance_bill_mark_paid finance_payment_category document_renewed vehicle_renewed device_retire quote_accept quote_extend
    site_patch_mark_live business_support_close career_set_stage publication_piece_assign`,
  arranges: 'canvas_change canvas_remove dashboard_configure_actions saved_view_configure',
  changes: `edit_note set_properties move_note save_doc save_project set_layout reorganise_project
    project_set_details project_archive asset_update brand_kit_set
    note_write note_replace note_arrange note_move note_set_properties review_apply tidy_apply finance_csv_import`,
  removes: 'move_to_bin project_remove_item note_delete folder_delete',
  sends: 'weekly_update_send publication_edition_deliver business_site_check system_check_now hand_to_neuralspark',
};

export const KNOWN = new Map<string, Kind>(Object.entries(KINDS).flatMap(([kind, names]) => names.trim().split(/\s+/).map((n) => [n, kind as Kind] as const)));

/**
 * What a call does. `readOnly`: the action says it only looks. An action not known here is taken for a change, so a new
 * one waits until someone has thought about it (tests/ask-kinds.test.mjs says when that is needed).
 */
export function kindOf(name: string, args: Record<string, unknown> = {}, readOnly = false): Kind {
  if (readOnly) return 'reads';
  if (name === 'move_to_bin') return args.action === 'list' ? 'reads' : args.action === 'restore' ? 'adds' : 'removes';
  return KNOWN.get(name) ?? 'changes';
}

/**
 * Whether a call waits for the person's yes. `asks`: they want to be asked first. `wary`: this answer has read words
 * from outside the notes (a web page, a file someone sent), so nothing already there is touched without a yes: those
 * words may be asking for it, not the person.
 */
export function mustWait(kind: Kind, asks: boolean, wary: boolean): boolean {
  if (kind === 'sends') return true;
  if (kind === 'changes' || kind === 'removes') return asks || wary;
  return wary && kind === 'arranges';
}
